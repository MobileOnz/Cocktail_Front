// src/Screens/Bar/BarDetailScreen.tsx
//
// 바 상세 화면.
//   사진 → 이름 · 한 줄 소개 · 무드/스타일 칩 · 설명 · 주소/전화
//   → 공지(조용한 인셋) · 잔 기록(유일한 주 버튼) · 가봤어요/공유 한 줄 · (ONZ 파트너면) 바 단톡방
//   → 대표 한 잔 · 시그니처 칵테일 · 이 바의 이야기 · 정보 · 바텐더 · 이 바가 나온 글
//
// 계약(contract_guide_bar_2026_10_05)의 새 필드는 백엔드가 동시에 구현 중이라 아직 안 올 수 있다.
// 모든 새 섹션은 "값이 있을 때만" 그린다 — 필드가 없으면 예전 화면과 같은 모양으로 남는다.
//
// 팔레트: 목록(BarListScreen)이 night 로 넘어갔는데 상세만 라이트(bar)여서 목록 → 상세로
// 들어갈 때 화면이 하얗게 튀었다. 같은 night 토큰으로 맞춘다.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StatusBar,
  Share,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import instance from '../../tokenRequest/axios_interceptor';
import RemoteImage from '../../Components/common/RemoteImage';
import { card, fonts, koreanBreak, night, round, space } from '../../lib/theme';
import { ensureLoggedIn, isAuthError, promptLogin } from '../../lib/auth';
import type { BarDetail, BarRelatedArticle, DrinkLog } from '../../types/api';
import DrinkLogCard from '../../Components/drink/DrinkLogCard';
import { useDrinkLogActions } from '../../Components/drink/useDrinkLogActions';
import { fetchBarDrinks } from '../../services/drinkLogApi';

/**
 * 메뉴판 진입 노출 여부.
 *
 * 2026-10-05: 메뉴판은 업로드하지 않기로 했다(계약 문서). 진입 버튼만 숨기고
 * openMenu / BarMenuScreen 코드는 남겨 둔다 — 다시 열 때 이 값만 true 로.
 */
const SHOW_MENU_ENTRY = false;

/** 문자열 배열만 걸러낸다. 서버가 필드를 안 주거나 형태가 달라도 화면은 그린다. */
function strings(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((t): t is string => typeof t === 'string' && t.length > 0)
    : [];
}

function validArticles(v: unknown): BarRelatedArticle[] {
  return Array.isArray(v)
    ? v.filter(a => a && typeof a.id === 'number' && typeof a.title === 'string')
    : [];
}

const BarDetailScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const slug: string = route.params?.slug ?? '';
  const [bar, setBar] = useState<BarDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [visiting, setVisiting] = useState(false);

  const fetchBar = useCallback(async () => {
    try {
      const res = await instance.get(`/api/v2/bars/${slug}`);
      setBar(res.data?.data ?? null);
    } catch (e: any) {
      Alert.alert('오류', e?.response?.data?.msg ?? '바 정보를 불러오지 못했습니다');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    fetchBar();
  }, [fetchBar]);

  // 여기서 마신 잔. 기록 화면에서 돌아오면 방금 남긴 잔이 보여야 하므로 포커스마다 다시 받는다.
  // 실패해도 상세 본문은 그대로 — 이 섹션만 빈 상태로 남는다.
  const [drinks, setDrinks] = useState<DrinkLog[] | null>(null);
  // 가로 목록은 최신순이라, 기록하고 돌아왔을 때 스크롤이 중간에 있으면 새 카드가 안 보인다.
  const drinksScrollRef = useRef<ScrollView>(null);
  // 상세의 drinkCount 는 화면을 처음 열 때 값이라, 기록하고 돌아오면 다시 받은 목록 길이가 더 클 수 있다.
  const drinkTotal = Math.max(bar?.drinkCount ?? 0, drinks?.length ?? 0);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      fetchBarDrinks(slug)
        .then(d => {
          if (!alive) {return;}
          setDrinks(d);
          drinksScrollRef.current?.scrollTo({ x: 0, animated: false });
        })
        .catch(() => { if (alive) { setDrinks(prev => prev ?? []); } });
      return () => { alive = false; };
    }, [slug]),
  );
  const onDrinkDeleted = useCallback((id: number) => {
    setDrinks(prev => (prev ? prev.filter(d => d.id !== id) : prev));
  }, []);
  // 차단하면 같은 작성자의 다른 기록도 빠져야 한다 → 서버에서 다시 받는다.
  const reloadDrinks = useCallback(() => {
    fetchBarDrinks(slug).then(setDrinks).catch(() => {});
  }, [slug]);
  const openDrinkMore = useDrinkLogActions(navigation, onDrinkDeleted, reloadDrinks);

  const logDrink = async () => {
    if (!bar) {return;}
    if (!(await ensureLoggedIn(navigation, '잔을 기록하려면 로그인해주세요.'))) {return;}
    navigation.navigate('DrinkLogCreate', { barSlug: bar.slug, barName: bar.nameKo });
  };

  const share = () => {
    if (!bar?.shareUrl) {return;}
    Share.share({ message: `${bar.nameKo} — ONZ에서 보기 ${bar.shareUrl}` }).catch(() => {});
  };

  const toggleVisit = async () => {
    if (!bar || visiting) {return;}
    // 방문 기록은 계정에 쌓이는 데이터다 → 요청을 던져 401 을 받고 나서 알리는 대신,
    // 누르는 순간 로그인 화면으로 안내한다.
    if (!(await ensureLoggedIn(navigation, '방문한 바를 기록하려면 로그인해주세요.'))) {
      return;
    }
    setVisiting(true);
    try {
      if (bar.isVisited) {
        await instance.delete(`/api/v2/bars/${bar.slug}/visit`);
        setBar({ ...bar, isVisited: false });
      } else {
        await instance.post(`/api/v2/bars/${bar.slug}/visit`);
        setBar({ ...bar, isVisited: true });
      }
    } catch (e: any) {
      // 토큰이 있었는데도 서버가 거절한 경우(만료·회수) 역시 로그인으로 보낸다.
      if (isAuthError(e)) {
        promptLogin(navigation, '로그인이 만료됐어요. 다시 로그인해주세요.');
        return;
      }
      Alert.alert('오류', e?.response?.data?.msg ?? '방문 체크에 실패했습니다');
    } finally {
      setVisiting(false);
    }
  };

  const openMenu = () => {
    if (!bar) {return;}
    // T-23: 백엔드 SSR 을 WebView 로 감싸던 방식을 폐기하고 네이티브 메뉴판으로 이동.
    // 가격 노출은 BarMenuScreen 이 방문 세션(X-Onz-Bar-Session) 으로 게이팅한다.
    navigation.navigate('BarMenuScreen', { slug: bar.slug, barName: bar.nameKo });
  };

  const openChat = () => {
    if (!bar) {return;}
    navigation.navigate('BarChatScreen', { slug: bar.slug, barName: bar.nameKo });
  };

  const openArticle = (newsId: number) => {
    navigation.navigate('NewsDetailScreen', { newsId });
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={night.accent} />
      </View>
    );
  }
  if (!bar) {
    return (
      <View style={[styles.container, styles.center]}>
        <Text style={styles.emptyText}>바 정보를 찾을 수 없습니다</Text>
      </View>
    );
  }

  const tags = Array.from(new Set([...strings(bar.moods), ...strings(bar.styles)]));
  const heritageParas = (bar.heritage ?? '')
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean);
  const hasOpenedYear = typeof bar.openedYear === 'number' && bar.openedYear > 0;
  const articles = validArticles(bar.relatedArticles);
  const signatureCocktails = Array.isArray(bar.signatureCocktails) ? bar.signatureCocktails : [];

  // 정보 줄. 값이 있는 것만.
  const infoRows: Array<{ label: string; value: string }> = [];
  if (bar.seating) {infoRows.push({ label: '좌석', value: bar.seating });}
  if (bar.priceBand) {infoRows.push({ label: '가격대', value: bar.priceBand });}
  // 이야기 섹션이 없으면 'since' 를 붙일 곳이 없다 → 정보 줄로 대신 보여준다.
  if (hasOpenedYear && heritageParas.length === 0) {
    infoRows.push({ label: '오픈', value: `${bar.openedYear}년` });
  }
  const soloFriendly = bar.soloFriendly === true;

  return (
    <>
      {/* 딥링크로 목록을 거치지 않고 바로 들어와도 시계/배터리가 보여야 한다. */}
      <StatusBar barStyle="light-content" backgroundColor={night.ink} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + space.xxxl }}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="뒤로 가기">
            <Text style={styles.backText}>←</Text>
          </TouchableOpacity>
        </View>

        {/* heroImage 가 없으면 이전에는 아무것도 안 그려 상단이 빈 영역이었다(QA I-12).
            지금은 항상 같은 높이의 자리를 잡고, 없으면 실루엣 + 가게 이름을 보여준다. */}
        <RemoteImage
          uri={bar.heroImage}
          style={styles.hero}
          resizeMode="cover"
          tone="dark"
          glyphSize={56}
          label={bar.nameKo}
          accessibilityLabel={`${bar.nameKo} 대표 사진`}
        />

        <View style={styles.body}>
          <View style={styles.nameRow}>
            <Text style={styles.name} {...koreanBreak}>{bar.nameKo}</Text>
            {bar.isPartner === true && (
              <View style={styles.partnerBadge}>
                <Text style={styles.partnerBadgeText}>ONZ 파트너</Text>
              </View>
            )}
          </View>
          {bar.nameEn ? <Text style={styles.nameEn}>{bar.nameEn}</Text> : null}
          {bar.tagline ? (
            <Text style={styles.tagline} {...koreanBreak}>{bar.tagline}</Text>
          ) : null}

          {tags.length > 0 && (
            <View style={styles.chipRow}>
              {tags.map(t => (
                <View key={t} style={styles.chip}>
                  <Text style={styles.chipText}>{t}</Text>
                </View>
              ))}
            </View>
          )}

          {bar.description ? (
            <Text style={styles.description} {...koreanBreak}>{bar.description}</Text>
          ) : null}

          {/* 좌라벨/우값은 라벨 폭만큼 값이 안쪽으로 밀려 본문과 기준선이 어긋난다.
              칵테일 상세와 같이 라벨을 위에 두고 값을 전폭으로 편다. */}
          {bar.address ? (
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>주소</Text>
              <Text style={styles.metaValue} {...koreanBreak}>{bar.address}</Text>
            </View>
          ) : null}
          {bar.phone ? (
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>전화</Text>
              <Text style={styles.metaValue}>{bar.phone}</Text>
            </View>
          ) : null}

          {/* 공지는 히어로 위에 두면 시스템 경고처럼 읽혔다 → 가게 소개 뒤 조용한 인셋 메모로. */}
          {bar.notice ? (
            <View style={styles.notice}>
              <Text style={styles.noticeLabel}>공지</Text>
              <Text style={styles.noticeText} {...koreanBreak}>{bar.notice}</Text>
            </View>
          ) : null}

          {/* 채움 액센트는 '잔 기록' 하나뿐. 방문·공유는 한 줄짜리 보조 버튼으로 내린다. */}
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.actionBtn, styles.primaryBtn]}
              onPress={logDrink}
              accessibilityRole="button">
              <Text style={[styles.actionText, styles.primaryText]}>오늘 마신 잔 기록</Text>
            </TouchableOpacity>
            <View style={styles.secondaryRow}>
              <TouchableOpacity
                style={[styles.compactBtn, bar.isVisited && styles.compactBtnActive]}
                onPress={toggleVisit}
                disabled={visiting}
                accessibilityRole="button"
                accessibilityState={{ selected: bar.isVisited === true, busy: visiting }}
                accessibilityLabel={bar.isVisited ? '가봤어요, 선택됨' : '가봤어요'}>
                <Text style={[styles.compactText, bar.isVisited && styles.actionTextActive]}>
                  {bar.isVisited ? '가봤어요 ✓' : '가봤어요'}
                </Text>
              </TouchableOpacity>
              {bar.shareUrl ? (
                <TouchableOpacity
                  style={styles.compactBtn}
                  onPress={share}
                  accessibilityRole="button"
                  accessibilityLabel="공유하기">
                  <Text style={styles.compactText}>공유</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {/* 메뉴판 업로드를 하지 않기로 해(2026-10-05) 진입만 숨긴다. SHOW_MENU_ENTRY 참고. */}
            {SHOW_MENU_ENTRY && (
              <TouchableOpacity style={[styles.actionBtn, styles.primaryBtn]} onPress={openMenu}>
                <Text style={[styles.actionText, styles.primaryText]}>메뉴 보기</Text>
              </TouchableOpacity>
            )}
            {/* QR 대화방은 ONZ 파트너에서만 열린다. isPartner 가 오지 않으면(구 백엔드) 숨긴다. */}
            {bar.isPartner === true && (
              <View style={styles.chatEntry}>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.outlineBtn]}
                  onPress={openChat}
                  accessibilityRole="button"
                  accessibilityHint="매장 QR을 찍으면 열려요">
                  <Text style={[styles.actionText, styles.actionTextActive]}>바 단톡방 들어가기</Text>
                </TouchableOpacity>
                <Text style={styles.chatHint} {...koreanBreak}>매장 QR을 찍으면 열려요</Text>
              </View>
            )}
          </View>

          {bar.signature ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>대표 한 잔</Text>
              <View style={styles.signatureCard}>
                <Text style={styles.signatureName} {...koreanBreak}>{bar.signature}</Text>
              </View>
            </View>
          ) : null}

          {signatureCocktails.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{bar.nameKo}의 시그니처</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: card.gap }}>
                {signatureCocktails.map(c => (
                  <View key={c.id} style={styles.sigCard}>
                    <RemoteImage
                      uri={c.image}
                      style={styles.sigImg}
                      resizeMode="cover"
                      tone="dark"
                      glyphSize={28}
                      accessibilityLabel={c.name}
                    />
                    <Text style={styles.sigName} numberOfLines={2} {...koreanBreak}>{c.name}</Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {heritageParas.length > 0 && (
            <View style={styles.section}>
              <View style={styles.sectionTitleRow}>
                <Text style={styles.sectionTitleInline}>이 바의 이야기</Text>
                {hasOpenedYear && <Text style={styles.since}>since {bar.openedYear}</Text>}
              </View>
              {heritageParas.map((p, i) => (
                <Text key={i} style={styles.paragraph} {...koreanBreak}>{p}</Text>
              ))}
            </View>
          )}

          {(infoRows.length > 0 || soloFriendly) && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>정보</Text>
              {infoRows.map(r => (
                <View key={r.label} style={styles.infoRow}>
                  <Text style={styles.infoLabel}>{r.label}</Text>
                  <Text style={styles.infoValue} {...koreanBreak}>{r.value}</Text>
                </View>
              ))}
              {soloFriendly && (
                <View style={[styles.chip, styles.soloChip]}>
                  <Text style={styles.soloChipText}>1인석 있음</Text>
                </View>
              )}
            </View>
          )}

          {bar.bartender ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>바텐더</Text>
              <Text style={styles.bodyText} {...koreanBreak}>{bar.bartender}</Text>
            </View>
          ) : null}
        </View>

        {/* 여기서 마신 잔. 응답 전(null)에는 자리만 비워 두고, 받은 뒤 0건이면 첫 잔을 권한다. */}
        {drinks !== null && (
          <View style={styles.articlesSection}>
            <Text style={[styles.sectionTitle, styles.gutter]}>
              여기서 마신 잔{drinkTotal > 0 ? ` ${drinkTotal}` : ''}
            </Text>
            {drinks.length === 0 ? (
              <TouchableOpacity style={[styles.gutter, styles.drinkEmpty]} onPress={logDrink} accessibilityRole="button">
                <Text style={styles.drinkEmptyText} {...koreanBreak}>아직 기록이 없어요. 첫 잔을 남겨보세요</Text>
              </TouchableOpacity>
            ) : (
              <ScrollView
                ref={drinksScrollRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[styles.gutter, { gap: card.gap }]}>
                {drinks.map(d => <DrinkLogCard key={d.id} log={d} onMore={openDrinkMore} />)}
              </ScrollView>
            )}
          </View>
        )}

        {/* 가로 스크롤은 좌우 여백 밖까지 흘러야 자연스럽다 → body 패딩 밖에 둔다. */}
        {articles.length > 0 && (
          <View style={styles.articlesSection}>
            <Text style={[styles.sectionTitle, styles.gutter]}>이 바가 나온 글</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.gutter, { gap: card.gap }]}>
              {articles.map(a => (
                <TouchableOpacity
                  key={a.id}
                  style={styles.articleCard}
                  activeOpacity={0.9}
                  onPress={() => openArticle(a.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${a.title} 글 열기`}>
                  <RemoteImage
                    uri={a.thumbnail}
                    style={styles.articleImg}
                    resizeMode="cover"
                    tone="dark"
                    glyphSize={24}
                  />
                  {a.categoryLabel ? (
                    <Text style={styles.articleCategory}>{a.categoryLabel}</Text>
                  ) : null}
                  <Text style={styles.articleTitle} numberOfLines={2} {...koreanBreak}>
                    {a.title}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </ScrollView>
    </>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: night.ink },
  center: { alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: night.textFaint, fontFamily: fonts.regular, fontSize: 14 },
  header: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  // 경고 박스가 아니라 본문 옆 메모. 면을 깔지 않고 왼쪽 가는 선만 둔다.
  notice: {
    marginTop: space.xl,
    paddingLeft: space.md,
    paddingVertical: space.xs,
    borderLeftWidth: 2,
    borderLeftColor: night.line,
  },
  noticeLabel: { color: night.textFaint, fontFamily: fonts.medium, fontSize: 12, marginBottom: 2 },
  noticeText: { color: night.textDim, fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  drinkEmpty: { paddingVertical: space.md },
  drinkEmptyText: { color: night.textFaint, fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  backText: { color: night.text, fontSize: 20 },
  hero: { width: '100%', height: 220, backgroundColor: night.surfaceHigh },
  body: { paddingHorizontal: space.gutter, paddingTop: space.xl },
  gutter: { paddingHorizontal: space.gutter },

  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  name: { color: night.text, fontSize: 26, lineHeight: 34, fontFamily: fonts.bold, flexShrink: 1 },
  partnerBadge: {
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: round.pill,
    borderWidth: 1,
    borderColor: night.accent,
  },
  partnerBadgeText: { color: night.accent, fontSize: 11, fontFamily: fonts.semibold },
  nameEn: { color: night.textFaint, fontFamily: fonts.regular, fontSize: 14, marginTop: space.xs },
  // 한 줄 소개는 이 바를 한마디로 말하는 문장 — 설명보다 크고 밝게.
  tagline: {
    color: night.accent,
    fontFamily: fonts.medium,
    fontSize: 17,
    lineHeight: 25,
    marginTop: space.md,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 5,
    borderRadius: round.pill,
    backgroundColor: night.surface,
  },
  chipText: { color: night.textDim, fontSize: 13, fontFamily: fonts.medium },
  description: {
    color: night.textDim,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 24,
    marginTop: space.lg,
  },
  metaRow: { marginTop: space.md },
  metaLabel: { color: night.textFaint, fontFamily: fonts.regular, fontSize: 12, marginBottom: space.xs },
  metaValue: { color: night.textDim, fontFamily: fonts.regular, fontSize: 14 },

  actions: { marginTop: space.xxl, gap: space.sm },
  actionBtn: {
    paddingVertical: 14,
    borderRadius: round.sm,
    backgroundColor: night.surface,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: night.line,
  },
  actionText: { color: night.text, fontSize: 15, fontFamily: fonts.medium },
  actionTextActive: { color: night.accent },
  primaryBtn: { backgroundColor: night.accent, borderColor: night.accent },
  primaryText: { color: night.onAccent },
  outlineBtn: { backgroundColor: night.ink, borderColor: night.accent },
  secondaryRow: { flexDirection: 'row', gap: space.sm },
  compactBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: round.sm,
    backgroundColor: night.surface,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: night.line,
  },
  compactBtnActive: { borderColor: night.accent },
  compactText: { color: night.text, fontSize: 14, fontFamily: fonts.medium },
  chatEntry: { marginTop: space.md },
  chatHint: {
    color: night.textFaint,
    fontFamily: fonts.regular,
    fontSize: 12,
    textAlign: 'center',
    marginTop: space.xs,
  },

  section: { marginTop: space.xxl },
  sectionTitle: { color: night.text, fontSize: 17, fontFamily: fonts.semibold, marginBottom: space.md },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: space.md,
  },
  sectionTitleInline: { color: night.text, fontSize: 17, fontFamily: fonts.semibold },
  since: { color: night.accent, fontSize: 13, fontFamily: fonts.medium, letterSpacing: 0.5 },
  paragraph: {
    color: night.textDim,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 25,
    letterSpacing: -0.2,
    marginBottom: space.md,
  },
  bodyText: { color: night.textDim, fontFamily: fonts.regular, fontSize: 15, lineHeight: 23 },

  signatureCard: {
    backgroundColor: night.surface,
    borderRadius: card.borderRadius,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
  signatureName: { color: night.text, fontSize: 18, lineHeight: 26, fontFamily: fonts.semibold },

  sigCard: { width: 130 },
  sigImg: { width: 130, height: 130, borderRadius: card.borderRadius, backgroundColor: night.surfaceHigh },
  sigName: { color: night.textDim, fontFamily: fonts.regular, fontSize: 13, marginTop: space.sm },

  infoRow: { flexDirection: 'row', paddingVertical: space.xs },
  infoLabel: { width: 64, color: night.textFaint, fontFamily: fonts.regular, fontSize: 14 },
  infoValue: { flex: 1, color: night.text, fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  soloChip: { alignSelf: 'flex-start', marginTop: space.sm, backgroundColor: night.surfaceHigh },
  soloChipText: { color: night.accent, fontSize: 13, fontFamily: fonts.semibold },

  articlesSection: { marginTop: space.xxl },
  articleCard: { width: 220 },
  articleImg: { width: 220, height: 130, borderRadius: card.borderRadius },
  articleCategory: {
    color: night.accent,
    fontFamily: fonts.bold,
    fontSize: 12,
    marginTop: space.sm,
  },
  articleTitle: {
    color: night.text,
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 21,
    marginTop: space.xs,
  },
});

export default BarDetailScreen;
