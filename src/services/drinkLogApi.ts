// drinkLogApi.ts — 마신 잔 기록(drink log) API.
//
// 바 화면들과 같이 React Query 없이 plain axios 로 부른다. 봉투는 unwrap 으로 벗긴다.
import instance from '../tokenRequest/axios_interceptor';
import { unwrap, type Envelope } from '../lib/api';
import { sessionHeader } from './BarSessionStore';
import type { DrinkLog, DrinkLogCreateRequest, DrinkLogPage } from '../types/api';

export const DRINK_MEMO_MAX = 200;

/** 사진 한 장 업로드 → 서버에 저장된 URL. fileUri 는 리사이즈를 마친 로컬 JPEG. */
export async function uploadDrinkPhoto(fileUri: string): Promise<string> {
  const formData = new FormData();
  formData.append('file', {
    uri: fileUri.startsWith('file://') ? fileUri : `file://${fileUri}`,
    name: `drink_${Date.now()}.jpg`,
    type: 'image/jpeg',
  } as any);
  const res = await instance.post<Envelope<{ url: string }>>(
    '/api/v2/uploads/drink-photo',
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return unwrap(res).url;
}

/**
 * 기록 남기기.
 * 바에서 남기는 기록이면 살아 있는 방문 세션 헤더를 같이 보낸다 — '방문 인증'은
 * 클라이언트가 주장하는 값이 아니라 서버가 세션으로 판단해야 하므로 body 에 verified 를 넣지 않는다.
 */
export async function createDrinkLog(body: DrinkLogCreateRequest): Promise<DrinkLog> {
  const headers = body.barSlug ? sessionHeader(body.barSlug) : {};
  const res = await instance.post<Envelope<DrinkLog>>('/api/v2/drink-logs', body, { headers });
  return unwrap(res);
}

export async function fetchMyDrinkLogs(cursor: number | null, limit = 20): Promise<DrinkLogPage> {
  const params: Record<string, number> = { limit };
  if (cursor !== null) { params.cursor = cursor; }
  const res = await instance.get<Envelope<DrinkLogPage>>('/api/v2/me/drink-logs', { params });
  return unwrap(res);
}

export async function deleteDrinkLog(id: number): Promise<void> {
  const res = await instance.delete<Envelope<boolean>>(`/api/v2/drink-logs/${id}`);
  unwrap(res);
}

export async function reportDrinkLog(id: number, reason?: string): Promise<void> {
  const res = await instance.post<Envelope<boolean>>(
    `/api/v2/drink-logs/${id}/report`,
    reason ? { reason } : {},
  );
  unwrap(res);
}

/** 작성자 차단. 그 사람의 기록이 내게 보이지 않고, 신고로도 접수된다. */
export async function blockDrinkLogAuthor(id: number): Promise<void> {
  const res = await instance.post<Envelope<boolean>>(`/api/v2/drink-logs/${id}/block`, {});
  unwrap(res);
}

/** 이 바에서 남겨진 공개 기록(최신순). 공개 엔드포인트. */
export async function fetchBarDrinks(slug: string, limit = 20): Promise<DrinkLog[]> {
  const res = await instance.get<Envelope<DrinkLog[]>>(`/api/v2/bars/${slug}/drinks`, { params: { limit } });
  const data = unwrap(res);
  return Array.isArray(data) ? data : [];
}

/**
 * 칵테일 고르기 목록. GET /api/v2/drink-logs/cocktail-options → [{ id, name, nameEn, image }]
 * (/api/v2/cocktails/names 는 자동완성용 일련번호라 진짜 칵테일 id 가 아니다 — 쓰면 "존재하지 않는 칵테일")
 */
export interface CocktailName {
  id: number;
  name: string;
  nameEn?: string | null;
  image?: string | null;
}

export async function fetchCocktailNames(): Promise<CocktailName[]> {
  const res = await instance.get<Envelope<CocktailName[]>>('/api/v2/drink-logs/cocktail-options');
  const data = unwrap(res);
  return Array.isArray(data) ? data.filter(c => typeof c?.id === 'number' && typeof c?.name === 'string') : [];
}
