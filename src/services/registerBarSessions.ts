/**
 * 단톡방(ChatTransport)이 QR·GPS 로 받은 방문 세션(BarSessionStore)을 보게 잇는다.
 *
 * 2026-11-15 발견: 이 등록이 어디에도 없어서 단톡방은 늘 "세션 없음"만 답하는 mock 을 봤다.
 * 매장 QR 을 찍어도 단톡방은 "매장 인증이 필요해요"에 멈췄다. 앱 시작 때 App.tsx 가 한 번 부른다.
 */
import { registerBarSessionStore, type BarSession as ChatSession } from './ChatTransport';
import { clearSession, getSession, saveSession, type BarSession } from './BarSessionStore';

export function registerBarSessions(): void {
  registerBarSessionStore({
    async get(slug) {
      // L0(인증 실패로 강등된 세션)은 단톡방에 들어갈 수 없다 → 없는 것과 같다.
      const s = getSession(slug);
      return s && s.trustLevel !== 'L0' ? { ...s, trustLevel: s.trustLevel } : null;
    },
    async set(slug, session: ChatSession) {
      const prev = getSession(slug);
      saveSession({ ...(prev ?? {}), ...session, slug } as BarSession);
    },
    async clear(slug) {
      clearSession(slug);
    },
  });
}
