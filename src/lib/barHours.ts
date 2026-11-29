/**
 * 영업시간 → "새벽 2시까지 열어요" 한 줄.
 * 서버의 BarHours.java(공유 페이지)와 같은 규칙이다. 둘을 함께 고친다.
 *
 * hours: {"mon":"19:00-02:00","sun":"closed"}. 끝 시각이 시작보다 작거나 같으면 다음 날 새벽까지.
 * 그래서 월요일 새벽 1시는 일요일 영업의 연장일 수 있다 — 전날을 먼저 본다.
 */
export type OpenState = 'open' | 'later' | 'closed' | 'unknown';
export interface OpenStatus {
  state: OpenState;
  label: string | null;
}

const KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const; // Date#getDay 순서

function parse(s: unknown): [number, number] | null {
  if (typeof s !== 'string' || !/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(s)) {
    return null;
  }
  const a = Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const b = Number(s.slice(6, 8)) * 60 + Number(s.slice(9, 11));
  return [a, b];
}

/** 1140 → "저녁 7시", 120 → "새벽 2시", 0/1440 → "자정", 90 → "새벽 1시 30분". */
export function clock(minutes: number): string {
  const m = minutes % (24 * 60);
  if (m === 0) {
    return '자정';
  }
  const h = Math.floor(m / 60);
  const mm = m % 60;
  let part: string;
  let hh: number;
  if (h < 6) { part = '새벽'; hh = h; }
  else if (h < 12) { part = '오전'; hh = h; }
  else if (h === 12) { part = '낮'; hh = 12; }
  else if (h < 18) { part = '오후'; hh = h - 12; }
  else { part = '저녁'; hh = h - 12; }
  if (h >= 21) {
    part = '밤';
  }
  return `${part} ${hh}시${mm > 0 ? ` ${mm}분` : ''}`;
}

/** now 는 기기 시각. 한국 손님이 한국 바를 보는 앱이라 기기 시간대를 그대로 쓴다. */
export function openStatus(hours: unknown, now: Date = new Date()): OpenStatus {
  if (!hours || typeof hours !== 'object') {
    return { state: 'unknown', label: null };
  }
  const h = hours as Record<string, string>;
  const minute = now.getHours() * 60 + now.getMinutes();
  const day = now.getDay();
  const y = parse(h[KEYS[(day + 6) % 7]]);
  if (y && y[1] <= y[0] && minute < y[1]) {
    return { state: 'open', label: `${clock(y[1])}까지 열어요` };
  }
  const raw = h[KEYS[day]];
  if (raw == null) {
    return { state: 'unknown', label: null };
  }
  if (raw === 'closed') {
    return { state: 'closed', label: '오늘은 쉬어요' };
  }
  const t = parse(raw);
  if (!t) {
    return { state: 'unknown', label: null };
  }
  const overnight = t[1] <= t[0];
  if (minute >= t[0] && (overnight || minute < t[1])) {
    return { state: 'open', label: `${clock(t[1])}까지 열어요` };
  }
  if (minute < t[0]) {
    return { state: 'later', label: `오늘 ${clock(t[0])}에 열어요` };
  }
  return { state: 'closed', label: '오늘 영업은 끝났어요' };
}
