/**
 * "처음 가는 날" 문답. 인스타 피드에서는 찾기 어려운, 처음 가는 손님이 실제로 묻는 것만 답한다.
 * 서버의 BarFirstVisit.java(공유 페이지)와 같은 규칙이다. 둘을 함께 고친다. 값이 없는 질문은 내지 않는다.
 */
export interface Qa { q: string; a: string }

export interface FirstVisitInput {
  seating?: string | null;
  soloFriendly?: boolean | null;
  priceBand?: string | null;
  signature?: string | null;
  moods?: string[] | null;
  styles?: string[] | null;
}

const MOOD_PHRASE: Record<string, string> = {
  '조용한 대화': '조용히 이야기 나누기',
  혼술: '혼자 한잔하기',
  활기찬: '떠들썩한 밤',
  '입문 환영': '칵테일이 처음인 날',
  음악: '음악 들으며 마시기',
  단체: '여럿이 가기',
  '늦은 밤': '늦은 밤 한잔',
  루프탑: '루프탑에서 한잔',
};

const clean = (s?: string | null) => (s && s.trim() ? s.trim() : null);

export function moodSentence(moods?: string[] | null, styles?: string[] | null): string | null {
  const m = (moods ?? []).slice(0, 2).map(x => MOOD_PHRASE[x] ?? x);
  const s = (styles ?? []).slice(0, 2);
  if (m.length === 0 && s.length === 0) {
    return null;
  }
  const parts: string[] = [];
  if (m.length) { parts.push(`${m.join(', ')}에 좋아요.`); }
  if (s.length) { parts.push(`${s.join(', ')} 쪽을 잘해요.`); }
  return parts.join(' ');
}

export function firstVisit(b: FirstVisitInput): Qa[] {
  const out: Qa[] = [];
  const seating = clean(b.seating);
  if (b.soloFriendly === true) {
    out.push({ q: '혼자 가도 되나요?', a: seating ? `네. ${seating}이라 혼자 앉기 편해요.` : '네, 혼자 오는 손님도 편하게 앉아요.' });
  } else if (b.soloFriendly === false) {
    out.push({ q: '혼자 가도 되나요?', a: `둘 이상이 더 편한 곳이에요.${seating ? ` ${seating}.` : ''}` });
  } else if (seating) {
    out.push({ q: '자리는 어때요?', a: `${seating}.` });
  }
  const price = clean(b.priceBand);
  if (price) { out.push({ q: '얼마쯤 들어요?', a: `${price} 정도예요.` }); }
  const sig = clean(b.signature);
  if (sig) { out.push({ q: '뭘 마시면 좋을까요?', a: `처음이라면 ${sig}부터요.` }); }
  const mood = moodSentence(b.moods, b.styles);
  if (mood) { out.push({ q: '어떤 분위기예요?', a: mood }); }
  return out;
}

/** 직선거리(km) → 걸어서 몇 분. 골목을 감안해 직선거리의 1.3배를 분속 70m 로 걷는다고 본다. */
export function walkMinutes(km: number): number {
  return Math.max(1, Math.round((km * 1000 * 1.3) / 70));
}
