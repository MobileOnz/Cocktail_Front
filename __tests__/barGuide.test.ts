import { clock, openStatus } from '../src/lib/barHours';
import { firstVisit, moodSentence, walkMinutes } from '../src/lib/barFirstVisit';

// 2026-11-16 은 월요일. 서버 BarHoursTest 와 같은 사례.
const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m);
const hours = { sun: '18:00-02:00', mon: '19:00-02:00', tue: 'closed' };

describe('openStatus', () => {
  it('영업 중이면 닫는 시각', () => {
    expect(openStatus(hours, at(16, 21))).toEqual({ state: 'open', label: '새벽 2시까지 열어요' });
  });
  it('자정 넘어 새벽은 전날 영업', () => {
    expect(openStatus(hours, at(16, 1, 30)).state).toBe('open');
    expect(openStatus(hours, at(17, 1)).label).toBe('새벽 2시까지 열어요');
  });
  it('열기 전, 쉬는 날, 끝난 뒤', () => {
    expect(openStatus(hours, at(16, 15)).label).toBe('오늘 저녁 7시에 열어요');
    expect(openStatus(hours, at(17, 20)).label).toBe('오늘은 쉬어요');
    expect(openStatus({ mon: '18:00-23:00' }, at(16, 23, 30)).label).toBe('오늘 영업은 끝났어요');
  });
  it('정보가 없으면 말하지 않는다', () => {
    expect(openStatus(null, at(16, 21)).state).toBe('unknown');
    expect(openStatus({ tue: '19:00-02:00' }, at(16, 21)).state).toBe('unknown');
  });
  it('시각을 한국어로', () => {
    expect(clock(0)).toBe('자정');
    expect(clock(90)).toBe('새벽 1시 30분');
    expect(clock(22 * 60)).toBe('밤 10시');
    expect(clock(12 * 60)).toBe('낮 12시');
  });
});

describe('firstVisit', () => {
  it('서버와 같은 문장', () => {
    expect(moodSentence(['조용한 대화', '혼술', '데이트'], ['하이볼'])).toBe('조용히 이야기 나누기, 혼자 한잔하기에 좋아요. 하이볼 쪽을 잘해요.');
  });
  it('값이 있는 질문만', () => {
    const qa = firstVisit({ soloFriendly: true, seating: '바 좌석 8석', signature: '막차 하이볼', priceBand: null });
    expect(qa.map(x => x.q)).toEqual(['혼자 가도 되나요?', '뭘 마시면 좋을까요?']);
    expect(qa[0].a).toBe('네. 바 좌석 8석이라 혼자 앉기 편해요.');
    expect(firstVisit({})).toEqual([]);
  });
  it('걸어서 몇 분', () => {
    expect(walkMinutes(0.3)).toBe(6);
    expect(walkMinutes(0.01)).toBe(1);
  });
});
