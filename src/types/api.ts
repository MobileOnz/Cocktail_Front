/**
 * 백엔드 응답 타입 (T-21).
 *
 * 전부 로컬 백엔드(http://localhost:18080/onz)의 **실제 응답을 curl 로 확인**해 작성했다.
 * 계획서 §4.1 의 초안 계약과 다른 부분이 있으며, 여기서는 **실물**을 따른다.
 *   - NewsCard 에 author / thumbUrl / readMinutes 는 없다 → source / viewCount 가 실재
 *   - CocktailStep 에 id 는 없다 → stepOrder 가 사실상 키
 *   - FeedItem 의 type 은 'news' | 'guide' 뿐 ('cocktail' 없음)
 *   - FeedItem 은 @JsonInclude(NON_NULL) 이라 null 필드가 **키째로 빠진다** → 전부 optional
 */

export type NewsCategoryCode =
  | 'BEGINNER'
  | 'EXPERT'
  | 'TREND'
  | 'WHISKY'
  | 'CARTOON';

/** GET /api/v2/news → data.items[] , GET /api/v2/news/featured → data[] */
export interface NewsCard {
  id: number;
  title: string;
  summary: string | null;
  category: NewsCategoryCode | string;
  /**
   * 서버가 내려주는 한국어 라벨(매거진은 subcategory). 프론트에서 매핑하지 말 것.
   * 단, 매거진 새 카테고리 글은 subcategory 가 비어 null 일 수 있다 → 그때만
   * MAGAZINE_CATEGORY_LABELS 로 대신한다(NewsScreen.cardLabel).
   */
  categoryLabel: string | null;
  imageUrl: string | null;
  source: string | null;
  sourceUrl: string | null;
  /** ISO-8601 LocalDateTime, 타임존 없음. 예: "2026-06-25T16:43:51.297446" */
  publishedAt: string;
  viewCount: number;
  /** 매거진 영상 글의 유튜브·인스타 링크(서버가 표준 주소로 정리). 구 서버·영상 없는 글은 없거나 null. */
  videoUrl?: string | null;
}

/** GET /api/v2/news/{id} → data */
export interface NewsDetail extends NewsCard {
  content: string | null;
}

/** GET /api/v2/news → data */
export interface NewsFeedResponse {
  items: NewsCard[];
  /** 다음 페이지 커서. 없으면 null. 문자열이다(숫자 아님). */
  nextCursor: string | null;
}

/* ── 매거진 카테고리 (contract_guide_bar_2026_10_05) ──
 * 목록 GET /api/v2/magazine?category=<코드>. 카드의 category 에 코드, categoryLabel 에
 * subcategory(칩 라벨)가 온다 — categoryLabel 이 비어 있을 때만 아래 라벨로 대신한다. */
export type MagazineCategoryCode = 'STORY' | 'BAR_STORY' | 'BAR_PICK' | 'NEWS' | 'GUIDE';

export const MAGAZINE_CATEGORY_LABELS: Record<MagazineCategoryCode, string> = {
  STORY: '스토리',
  BAR_STORY: '바텐더 노트',
  BAR_PICK: '탐방기',
  NEWS: '뉴스',
  GUIDE: '가이드',
};

/* ── 매거진(블록형 콘텐츠) ──
 * 목록 GET /api/v2/magazine 은 NewsFeedResponse 와 동일 형태({items,nextCursor}),
 * items 는 NewsCard 와 필드 호환(imageUrl/categoryLabel/source). 목록은 별도 타입 불필요.
 * 상세 GET /api/v2/magazine/{id} 만 아래 블록 구조로 온다.
 * content/refs/titleLines 는 서버가 원본 JSON(@JsonRawValue)으로 방출 → axios 가 실제 배열/객체로 파싱한다.
 * 블록 내부 키는 snake_case(name_en, cocktail_id) 유지. */
export interface MagazineMark {
  text: string;
  style: 'bold' | string;
}
export interface CocktailSpecRow {
  k: string;
  v: string;
}
export type MagazineBlock =
  | { type: 'paragraph'; text: string; marks?: MagazineMark[] }
  | { type: 'heading'; level?: number; text: string }
  | { type: 'image'; src: string; caption?: string }
  | { type: 'quote'; text: string; cite?: string }
  | {
      type: 'cocktail_spec';
      name?: string;
      name_en?: string;
      image?: string;
      cocktail_id?: number | null;
      specs?: CocktailSpecRow[];
    }
  | {
      /** 매거진 글 안의 바 카드. 누르면 BarDetailScreen { slug: bar_slug }. */
      type: 'bar_card';
      bar_slug?: string;
      name?: string;
      tagline?: string | null;
      image?: string | null;
      area?: string | null;
    }
  // 미지원 타입은 렌더러가 스킵한다.
  | { type: string; [key: string]: unknown };

export interface MagazineSource {
  title: string;
  url: string;
}
export interface MagazineRefs {
  sources?: MagazineSource[];
  related_article_slugs?: string[];
  cocktail_ids?: number[];
}

/** GET /api/v2/magazine/{id} → data */
export interface MagazineDetail {
  id: number;
  slug: string;
  title: string;
  titleLines: string[] | null;
  dek: string | null;
  category: string;
  subcategory: string | null;
  heroImage: string | null;
  coverImage: string | null;
  thumbnail: string | null;
  imageCaption: string | null;
  authorName: string | null;
  content: MagazineBlock[];
  refs: MagazineRefs | null;
  readingTimeMin: number | null;
  viewCount: number;
  /** ISO-8601 LocalDateTime, 타임존 없음. */
  publishedAt: string;
  tags: string[];
  /** 있으면 대표 이미지 자리에 영상을 재생한다. */
  videoUrl?: string | null;
}

/** GET /api/v2/cocktails/{id}/steps → data[] */
export interface CocktailStep {
  stepOrder: number;
  instruction: string;
  imageUrl: string | null;
  durationSec: number | null;
  tip: string | null;
  toolIds: number[];
}

/** GET /api/v2/main → data.hero (nullable) */
export interface Hero {
  cocktailId: number;
  name: string;
  imageUrl: string | null;
  heroReason: string;
}

/**
 * GET /api/v2/main → data.feed[]
 * 판별 유니온. NON_NULL 직렬화라 해당 타입에 없는 키는 아예 존재하지 않는다.
 */
export type FeedItem =
  | {
      type: 'news';
      id: number;
      title: string;
      summary?: string | null;
      category?: string;
      categoryLabel?: string;
      imageUrl?: string | null;
      publishedAt?: string;
      videoUrl?: string;
    }
  | {
      type: 'guide';
      part: number;
      title: string;
      imageUrl?: string | null;
    };

/** GET /api/v2/main → data */
export interface MainResponse {
  hero: Hero | null;
  feed: FeedItem[];
  nextCursor: string | null;
}

/* ── 바 (contract_guide_bar_2026_10_05) ──
 * 계약의 새 필드는 백엔드가 동시에 구현 중이라 아직 안 올 수 있다 → 전부 optional.
 * 화면은 키가 없거나 null 이어도 해당 줄/섹션을 그리지 않을 뿐 깨지지 않아야 한다. */

/** GET /api/v2/bars , /api/v2/bars/nearby → data[] */
export interface BarListItem {
  id: number;
  slug: string;
  nameKo: string;
  nameEn?: string | null;
  heroImage?: string | null;
  address?: string | null;
  status?: string;
  distanceKm?: number;
  featuredWeight?: number;
  updatedAt?: string;
  /** 무드 태그. 예: ["조용한 대화","혼술","데이트"] */
  moods?: string[] | null;
  /** 스타일 태그. 예: ["클래식","시그니처","하이볼"] */
  styles?: string[] | null;
  /** 한 줄 소개. 예: "막차를 놓친 밤의 정류장" */
  tagline?: string | null;
  /** 예: "칵테일 1.8~2.4만원" */
  priceBand?: string | null;
  /** ONZ 파트너(가맹점, QR 대화방 가능) 여부 */
  isPartner?: boolean | null;
  /** 동네. 예: "논현" */
  area?: string | null;
  /** 요일별 영업시간 {"mon":"19:00-02:00","sun":"closed"}. lib/barHours.ts 가 읽는다 */
  hours?: Record<string, string> | null;
}

export interface BarRelatedArticle {
  id: number;
  title: string;
  thumbnail: string | null;
  categoryLabel: string | null;
}

/** GET /api/v2/bars/{slug} → data */
export interface BarDetail extends BarListItem {
  address?: string | null;
  lat?: number;
  lng?: number;
  phone?: string | null;
  description?: string | null;
  signatureCocktails?: Array<{ id: number; name: string; image: string | null }> | null;
  isVisited?: boolean;
  openedYear?: number | null;
  /** 이름 유래·역사 문단. 여러 문단이면 \n\n */
  heritage?: string | null;
  /** 대표 한 잔 이름 */
  signature?: string | null;
  soloFriendly?: boolean | null;
  /** 예: "바 8석 · 테이블 2개" */
  seating?: string | null;
  /** 예: "차범규 · 경력 12년" */
  bartender?: string | null;
  /** 이 바를 bar_card 블록으로 다룬 매거진 글 */
  relatedArticles?: BarRelatedArticle[] | null;
  /** 동네 이름. 예: "을지로" */
  area?: string | null;
  /** 가게 공지(임시 휴무 등). 있으면 상단 배너로 띄운다. */
  notice?: string | null;
  /** 이 바에서 기록된 공개 잔 수 */
  drinkCount?: number;
  /** 공유용 웹 주소 */
  shareUrl?: string;
}

export interface BarTagCount {
  name: string;
  count: number;
}

/** GET /api/v2/bars/moods → data (칩 재료, count 내림차순) */
export interface BarMoodsResponse {
  moods: BarTagCount[];
  styles: BarTagCount[];
  /** 동네(바가 있는 곳만, 많은 순). 옛 서버는 보내지 않는다 */
  areas?: BarTagCount[];
}

/* ── 마신 잔 기록 (drink log) ── */

/** 마신 잔 한 건. GET /api/v2/me/drink-logs, /api/v2/bars/{slug}/drinks 의 원소. */
export interface DrinkLog {
  id: number;
  barSlug: string | null;
  barName: string | null;
  cocktailId: number | null;
  /** 목록에 있는 칵테일이면 그 이름, 직접 입력이면 customName */
  cocktailName: string;
  cocktailImage: string | null;
  /** 1..5. 별점 없이 남길 수 있다 */
  rating: number | null;
  photoUrl: string | null;
  memo: string | null;
  /** QR 방문 세션 중에 남긴 기록 */
  verified: boolean;
  /** 내가 쓴 기록인지 (삭제 가능 여부) */
  mine: boolean;
  /** ISO */
  createdAt: string;
}

/** POST /api/v2/drink-logs body. cocktailId 나 customName 중 하나는 있어야 한다. */
export interface DrinkLogCreateRequest {
  barSlug?: string;
  cocktailId?: number;
  customName?: string;
  rating?: number;
  photoUrl?: string;
  /** ≤200자 */
  memo?: string;
}

/** GET /api/v2/me/drink-logs → data */
export interface DrinkLogPage {
  items: DrinkLog[];
  nextCursor: number | null;
  total: number;
}
