// src/Screens/Bar/BarChatScreen.tsx
//
// 매장 익명 채팅 (T-24).
//
// 이전 버전은 화면이 직접 위치 권한을 받고 /chat/enter 를 호출했다. 그 엔드포인트는 없어졌다.
// 지금 구조는 이렇다:
//
//   T-22(s2)   방문 세션 발급 (QR/GPS) ──> BarSessionStore.set(slug, session)
//   T-24(여기) BarSessionStore.get(slug) ──> ChatTransport ──> SSE (실패 시 폴링)
//
// 즉 이 화면은 위치를 다루지 않는다. 저장된 세션을 읽어 쓸 뿐이다.
// 채팅은 trustLevel >= L1 이면 된다. QR(L2)은 가격에만 필요하다.
//
// 익명성: 서버의 bar_chat_message 에는 member_id 가 없다. 우리가 아는 건 authorRef 뿐이고,
// 차단도 authorRef 기준이다. 그래서 이 화면은 누가 누군지 알 방법이 없다 — 의도된 것이다.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  AppStateStatus,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import instance from '../../tokenRequest/axios_interceptor';
import { getToken } from '../../tokenRequest/Token';
import {
  BarSession,
  ChatFatalError,
  ChatMessage,
  ChatTransport,
  ConnectionState,
  TransportKind,
  canChat,
  getBarSessionStore,
  needsReauth,
} from '../../services/ChatTransport';
import { createChatTransport } from '../../services/SseTransport';
import { bar as barTheme, fonts } from '../../lib/theme';
import { isAuthError } from '../../lib/auth';

const SESSION_HEADER = 'X-Onz-Bar-Session';

type Phase = 'loading' | 'needsSession' | 'ready' | 'denied';

const REPORT_REASONS: { key: string; label: string }[] = [
  { key: 'SPAM', label: '스팸/도배' },
  { key: 'ABUSE', label: '욕설/혐오' },
  { key: 'SEXUAL', label: '성적인 내용' },
  { key: 'ADVERTISE', label: '광고/홍보' },
  { key: 'OTHER', label: '기타' },
];

function formatTime(iso: string): string {
  if (!iso) {
    return '';
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** 배지 문구. 사용자는 SSE 라는 말을 알 필요가 없다. */
function badgeOf(state: ConnectionState, kind: TransportKind): { text: string; color: string } {
  if (state === 'open') {
    return { text: '연결됨', color: barTheme.success };
  }
  if (state === 'polling') {
    return { text: kind === 'poll' ? '폴링' : '연결됨', color: barTheme.warning };
  }
  if (state === 'connecting' || state === 'reconnecting') {
    return { text: '재연결중', color: barTheme.warning };
  }
  return { text: '연결 끊김', color: barTheme.textTertiary };
}

const BarChatScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute();
  const params = (route.params ?? {}) as { slug?: string; barName?: string };
  const slug = params.slug ?? '';
  // QR 링크로 바로 들어오면 바 이름이 없다 → 받아 와서 제목에 쓴다. 받기 전·실패 시엔 '바 단톡방'.
  const [fetchedName, setFetchedName] = useState<string | null>(null);
  useEffect(() => {
    if (params.barName || !slug) {return;}
    instance.get(`/api/v2/bars/${slug}`).then(r => setFetchedName(r.data?.data?.nameKo ?? null)).catch(() => {});
  }, [params.barName, slug]);
  const barName = params.barName ?? fetchedName ?? '바 단톡방';

  const [phase, setPhase] = useState<Phase>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // denied 인 이유가 '로그인 없음'인지. 그렇다면 '다시 시도'가 아니라 로그인으로 보내야 한다.
  const [needsLogin, setNeedsLogin] = useState(false);
  const [session, setSession] = useState<BarSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [connState, setConnState] = useState<ConnectionState>('connecting');
  const [connKind, setConnKind] = useState<TransportKind>('sse');
  const [reportTarget, setReportTarget] = useState<ChatMessage | null>(null);

  const listRef = useRef<FlatList<ChatMessage>>(null);
  const transportRef = useRef<ChatTransport | null>(null);
  /** 재진입 시 이어받을 커서. transport 를 새로 만들 때 넘긴다. */
  const cursorRef = useRef<number | null>(null);

  // ── 메시지 병합 ──────────────────────────────────────────────────────────
  // SSE 백필과 라이브가 겹칠 수 있고, 폴링 강등 시에도 경계에서 중복이 날 수 있다.
  // id 로 멱등하게 합친다.
  const upsert = useCallback((incoming: ChatMessage) => {
    setMessages(prev => {
      const idx = prev.findIndex(m => m.id === incoming.id);
      if (idx >= 0) {
        const next = prev.slice();
        next[idx] = incoming;
        return next;
      }
      const next = prev.concat(incoming);
      next.sort((a, b) => a.id - b.id);
      return next;
    });
  }, []);

  const markHidden = useCallback((id: number) => {
    setMessages(prev => prev.map(m => (m.id === id ? { ...m, status: 'HIDDEN' as const } : m)));
  }, []);

  // ── 세션 로드 ────────────────────────────────────────────────────────────
  const loadSession = useCallback(async () => {
    setPhase('loading');
    setErrorMsg(null);
    try {
      const s = await getBarSessionStore().get(slug);
      if (!s || !canChat(s.trustLevel)) {
        setSession(null);
        setPhase('needsSession');
        return;
      }
      setSession(s);
      setPhase('ready');
    } catch {
      setSession(null);
      setPhase('needsSession');
    }
  }, [slug]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // ── 전송 계층 수명주기 ────────────────────────────────────────────────────
  const onFatal = useCallback((err: ChatFatalError) => {
    transportRef.current = null;
    if (needsReauth(err.reason)) {
      setSession(null);
      setPhase('needsSession');
      setErrorMsg(err.message);
      return;
    }
    setNeedsLogin(isAuthError(err));
    setPhase('denied');
    setErrorMsg(err.message);
  }, []);

  const connect = useCallback(async () => {
    if (!session) {
      return;
    }
    const token = await getToken();
    if (!token) {
      setNeedsLogin(true);
      setPhase('denied');
      setErrorMsg('오픈채팅은 로그인한 사용자만 참여할 수 있어요.');
      return;
    }
    transportRef.current?.stop();
    const transport = createChatTransport({
      slug,
      authToken: token,
      sessionToken: session.sessionToken,
      lastEventId: cursorRef.current,
      handlers: {
        onMessage: m => {
          cursorRef.current = Math.max(cursorRef.current ?? 0, m.id);
          upsert(m);
        },
        onHidden: e => markHidden(e.id),
        onState: (state, kind) => {
          setConnState(state);
          setConnKind(kind);
        },
        onFatal,
        onDowngrade: reason => {
          console.warn('[BarChat] SSE → 폴링 강등:', reason);
        },
      },
    });
    transportRef.current = transport;
    transport.start();
  }, [session, slug, upsert, markHidden, onFatal]);

  useEffect(() => {
    if (phase !== 'ready') {
      return;
    }
    connect();
    return () => {
      const t = transportRef.current;
      if (t) {
        cursorRef.current = t.lastEventId() ?? cursorRef.current;
        t.stop();
      }
      transportRef.current = null;
    };
  }, [phase, connect]);

  // 백그라운드에서 장기 연결을 붙들고 있을 이유가 없다. 복귀 시 Last-Event-ID 로 이어받는다.
  useEffect(() => {
    const onChange = (next: AppStateStatus) => {
      if (phase !== 'ready') {
        return;
      }
      if (next === 'active') {
        if (!transportRef.current) {
          connect();
        }
        return;
      }
      const t = transportRef.current;
      if (t) {
        cursorRef.current = t.lastEventId() ?? cursorRef.current;
        t.stop();
        transportRef.current = null;
      }
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [phase, connect]);

  // 새 메시지가 오면 하단으로.
  useEffect(() => {
    if (messages.length === 0) {
      return;
    }
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  }, [messages.length]);

  // ── 액션 ────────────────────────────────────────────────────────────────
  const send = async () => {
    const content = input.trim();
    if (!content || sending || !session) {
      return;
    }
    setSending(true);
    try {
      const res = await instance.post(
        `/api/v2/bars/${encodeURIComponent(slug)}/chat/messages`,
        { content },
        { headers: { [SESSION_HEADER]: session.sessionToken } },
      );
      setInput('');
      // 서버가 돌려준 내 메시지는 isMine:true 다. SSE 브로드캐스트본(isMine:false)보다
      // 먼저 넣어두면 내 말풍선이 즉시 오른쪽에 뜬다. 같은 id 라 중복되지 않는다.
      const mine = res.data?.data as ChatMessage | undefined;
      if (mine && typeof mine.id === 'number') {
        upsert({ ...mine, isMine: true });
      }
    } catch (e: unknown) {
      const err = e as { response?: { data?: { msg?: string } } };
      Alert.alert('전송 실패', err.response?.data?.msg ?? '메시지를 보내지 못했어요');
    } finally {
      setSending(false);
    }
  };

  const block = useCallback(
    async (item: ChatMessage) => {
      if (!session) {
        return;
      }
      try {
        await instance.post(
          `/api/v2/bars/${encodeURIComponent(slug)}/chat/identities/${item.authorRef}/block`,
          {},
          { headers: { [SESSION_HEADER]: session.sessionToken } },
        );
        // 서버도 이후 응답에서 걸러주지만, 화면은 즉시 반응해야 한다.
        setBlocked(prev => new Set(prev).add(item.authorRef));
      } catch (e: unknown) {
        const err = e as { response?: { data?: { msg?: string } } };
        Alert.alert('오류', err.response?.data?.msg ?? '차단하지 못했어요');
      }
    },
    [session, slug],
  );

  const onLongPress = (item: ChatMessage) => {
    if (item.isMine || item.status === 'HIDDEN') {
      return;
    }
    Alert.alert(item.nickname, '이 사용자에 대해 어떻게 할까요?', [
      { text: '신고하기', onPress: () => setReportTarget(item) },
      { text: '차단하기', style: 'destructive', onPress: () => { block(item); } },
      { text: '취소', style: 'cancel' },
    ]);
  };

  const report = async (reason: string) => {
    const target = reportTarget;
    setReportTarget(null);
    if (!target || !session) {
      return;
    }
    try {
      await instance.post(
        `/api/v2/bars/${encodeURIComponent(slug)}/chat/messages/${target.id}/report`,
        { reason, detail: '' },
        { headers: { [SESSION_HEADER]: session.sessionToken } },
      );
      Alert.alert('신고 접수', '신고가 접수됐어요. 여러 명이 신고하면 자동으로 가려집니다.');
    } catch (e: unknown) {
      const err = e as { response?: { data?: { msg?: string } } };
      Alert.alert('오류', err.response?.data?.msg ?? '신고하지 못했어요');
    }
  };

  // ── 렌더 ────────────────────────────────────────────────────────────────
  const visible = useMemo(() => messages.filter(m => !blocked.has(m.authorRef)), [messages, blocked]);
  const badge = badgeOf(connState, connKind);

  const renderItem = ({ item }: { item: ChatMessage }) => {
    if (item.status === 'HIDDEN') {
      return (
        <View style={styles.hiddenRow}>
          <Text style={styles.hiddenText}>신고가 누적되어 가려진 메시지입니다</Text>
        </View>
      );
    }
    const mine = item.isMine;
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onLongPress={() => onLongPress(item)}
        delayLongPress={350}
        style={[styles.messageRow, mine ? styles.rowMine : styles.rowOther]}>
        <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
          {!mine && (
            <Text style={styles.nickname} numberOfLines={1}>
              {item.nickname}
            </Text>
          )}
          <Text style={[styles.content, mine && styles.contentMine]}>{item.content}</Text>
          <Text style={[styles.time, mine && styles.timeMine]}>{formatTime(item.createdAt)}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" backgroundColor={barTheme.bg} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {barName}
          </Text>
          <Text style={styles.headerSub}>익명 채팅 · 7일 후 삭제</Text>
        </View>
        {phase === 'ready' && (
          <View style={styles.badge}>
            <View style={[styles.dot, { backgroundColor: badge.color }]} />
            <Text style={styles.badgeText}>{badge.text}</Text>
          </View>
        )}
      </View>

      {phase === 'loading' && (
        <View style={styles.center}>
          <ActivityIndicator color={barTheme.text} />
          <Text style={styles.hintText}>세션 확인 중…</Text>
        </View>
      )}

      {phase === 'needsSession' && (
        <View style={styles.center}>
          <Text style={styles.errorText}>
            {errorMsg ?? '매장 인증이 필요해요.\n가게 근처에서 인증하면 채팅에 참여할 수 있어요.'}
          </Text>
          {/* 안내만 하고 갈 곳이 없던 막다른 화면이었다 → 바로 QR 을 찍으러 간다. */}
          <TouchableOpacity
            style={[styles.retryBtn, styles.scanBtn]}
            onPress={() => navigation.navigate('QrScanScreen', { slug, barName })}
            accessibilityRole="button">
            <Text style={[styles.retryText, styles.scanText]}>매장 QR 찍기</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.retryBtn} onPress={() => { loadSession(); }}>
            <Text style={styles.retryText}>다시 확인</Text>
          </TouchableOpacity>
        </View>
      )}

      {phase === 'denied' && (
        <View style={styles.center}>
          <Text style={styles.errorText}>{errorMsg ?? '채팅에 입장할 수 없어요'}</Text>
          {needsLogin ? (
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={() => (navigation as any).navigate('Login')}>
              <Text style={styles.retryText}>로그인하러 가기</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.retryBtn} onPress={() => { loadSession(); }}>
              <Text style={styles.retryText}>다시 시도</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {phase === 'ready' && (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={insets.top + 8}>
          <FlatList
            ref={listRef}
            data={visible}
            keyExtractor={item => String(item.id)}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={styles.emptyText}>아직 메시지가 없어요. 첫 인사를 남겨보세요 :)</Text>
              </View>
            }
          />
          <View style={[styles.inputBar, { paddingBottom: insets.bottom + 8 }]}>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              placeholder={session ? `${session.nickname} (으)로 참여 중` : '메시지를 입력하세요'}
              placeholderTextColor={barTheme.textMuted}
              multiline
              maxLength={500}
            />
            <TouchableOpacity
              style={[styles.sendBtn, (!input.trim() || sending) && styles.sendBtnDisabled]}
              onPress={() => { send(); }}
              disabled={!input.trim() || sending}>
              <Text style={styles.sendText}>전송</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

      <Modal
        visible={reportTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReportTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>신고 사유</Text>
            {REPORT_REASONS.map(r => (
              <TouchableOpacity key={r.key} style={styles.reasonRow} onPress={() => { report(r.key); }}>
                <Text style={styles.reasonText}>{r.label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={styles.cancelRow} onPress={() => setReportTarget(null)}>
              <Text style={styles.cancelText}>취소</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: barTheme.bg },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: barTheme.border,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  backIcon: { color: barTheme.text, fontFamily: fonts.regular, fontSize: 20 },
  headerCenter: { flex: 1 },
  headerTitle: { color: barTheme.text, fontSize: 17, fontFamily: fonts.medium,},
  headerSub: { color: barTheme.textMuted, fontFamily: fonts.regular, fontSize: 11, marginTop: 2 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 20,
    backgroundColor: barTheme.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: barTheme.borderStrong,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { color: barTheme.textTertiary, fontFamily: fonts.regular, fontSize: 11 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  hintText: { color: barTheme.textTertiary, fontFamily: fonts.regular, fontSize: 13, marginTop: 12 },
  errorText: { color: barTheme.textSecondary, fontFamily: fonts.regular, fontSize: 14, textAlign: 'center', lineHeight: 21 },
  retryBtn: {
    marginTop: 20,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: barTheme.surfaceHigh,
    borderWidth: 1,
    borderColor: barTheme.borderStrong,
  },
  retryText: { color: barTheme.text, fontSize: 14, fontFamily: fonts.semibold,},
  scanBtn: { backgroundColor: barTheme.warning, borderColor: barTheme.warning, paddingHorizontal: 28 },
  scanText: { color: barTheme.textOnLight },
  listContent: { padding: 12, paddingBottom: 4 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80 },
  emptyText: { color: barTheme.textMuted, fontFamily: fonts.regular, fontSize: 13 },
  messageRow: { marginBottom: 10, flexDirection: 'row' },
  rowMine: { justifyContent: 'flex-end' },
  rowOther: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '78%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleOther: {
    backgroundColor: barTheme.surfaceHigh,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: barTheme.border,
    borderTopLeftRadius: 4,
  },
  bubbleMine: { backgroundColor: barTheme.text, borderTopRightRadius: 4 },
  nickname: { color: barTheme.textTertiary, fontSize: 11, fontFamily: fonts.semibold, marginBottom: 3 },
  content: { color: barTheme.textSecondary, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  contentMine: { color: barTheme.textOnLight },
  time: { color: barTheme.textMuted, fontFamily: fonts.regular, fontSize: 10, marginTop: 4, alignSelf: 'flex-end' },
  timeMine: { color: barTheme.textTertiary },
  hiddenRow: { marginBottom: 10, alignItems: 'center' },
  hiddenText: {
    color: barTheme.textMuted,
    fontFamily: fonts.regular,
    fontSize: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: barTheme.surface,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: barTheme.border,
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    backgroundColor: barTheme.surface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: barTheme.text,
    fontFamily: fonts.regular,
    fontSize: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: barTheme.border,
  },
  sendBtn: {
    paddingHorizontal: 16,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: barTheme.text,
  },
  sendBtnDisabled: { backgroundColor: barTheme.surfaceActive },
  sendText: { color: barTheme.textOnLight, fontSize: 14, fontFamily: fonts.bold,},
  modalBackdrop: {
    flex: 1,
    backgroundColor: barTheme.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  modalCard: {
    width: '100%',
    backgroundColor: barTheme.surface,
    borderRadius: 14,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: barTheme.borderStrong,
  },
  modalTitle: {
    color: barTheme.text,
    fontSize: 14,
    fontFamily: fonts.bold,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  reasonRow: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: barTheme.border,
  },
  reasonText: { color: barTheme.textSecondary, fontFamily: fonts.regular, fontSize: 15 },
  cancelRow: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: barTheme.border,
  },
  cancelText: { color: barTheme.textTertiary, fontFamily: fonts.regular, fontSize: 15, textAlign: 'center' },
});

export default BarChatScreen;
