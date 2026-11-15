// src/BottomTab/Bar/BarListScreen.tsx
//
// 바 리스트 — Recommend 탭을 대체. 3 정렬(큐레이션/최근/내 주변) + 필터.
// 정체성: "주변에서 지금 무드에 맞는 바 추천" (contract_guide_bar_2026_10_05).
//   '필터' → 바텀시트(분위기·스타일, GET /api/v2/bars/moods) → 적용하면 mood/style 파라미터로 다시 조회.
//   예전엔 무드 칩이 정렬 위에 늘 펼쳐져 있었다. 사용자 피드백: "칵테일 필터처럼 누르면 나오는 게 좋겠다"
//   → 레시피북과 같은 시트(OpenBottomSheet + FilterSheetParts)로 옮겼다.
//   카드는 사진 + 이름 + 가맹점 배지 + 한 줄 소개 + 무드/스타일 태그 + 주소·거리.
// 진입은 BarDetailScreen.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  PermissionsAndroid,
  Platform,
  StatusBar,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTabBarSpace, getFloatingTabBarStyle } from '../../lib/layout';
import { fonts, night, space, round, koreanBreak } from '../../lib/theme';
import RemoteImage from '../../Components/common/RemoteImage';
import Geolocation from 'react-native-geolocation-service';
import ErrorState from '../../Components/common/ErrorState';
import EmptyState from '../../Components/common/EmptyState';
import SkeletonList from '../../Components/common/SkeletonList';
import instance from '../../tokenRequest/axios_interceptor';
import { unwrap } from '../../lib/api';
import type { BarListItem, BarMoodsResponse } from '../../types/api';
import OpenBottomSheet, { OpenBottomSheetHandle } from '../../Components/BottomSheet/OpenBottomSheet';
import { FilterSheetFooter } from '../../Components/BottomSheet/FilterSheetParts';
import FilterTriggerRow from '../../Components/Filter/FilterTriggerRow';
import { openStatus } from '../../lib/barHours';
import { walkMinutes } from '../../lib/barFirstVisit';
import BarFilterBottomSheet, {
  BarFilter,
  BarFilterBottomSheetRef,
  EMPTY_BAR_FILTER,
  countBarFilters,
} from '../../Components/BottomSheet/BarFilterBottomSheet/BarFilterBottomSheet';

type Sort = 'curated' | 'distance' | 'recent';

/** 카드에 보일 태그 수. 많으면 사진 아래가 칩 더미가 돼 이름·소개가 묻힌다. */
const MAX_CARD_TAGS = 3;

/** 무드 먼저, 다음 스타일. 중복 제거 후 MAX_CARD_TAGS 개. 필드가 없으면 빈 배열. */
function cardTags(item: BarListItem): string[] {
  const all = [
    ...(Array.isArray(item.moods) ? item.moods : []),
    ...(Array.isArray(item.styles) ? item.styles : []),
  ].filter((t): t is string => typeof t === 'string' && t.length > 0);
  return Array.from(new Set(all)).slice(0, MAX_CARD_TAGS);
}

/** moods 응답의 moods/styles 에서 이름만. 계약은 {name,count}[] 이지만 문자열 배열이 와도 받는다. */
function tagNames(list: unknown): string[] {
  const raw: unknown[] = Array.isArray(list) ? list : [];
  return raw
    .map(m => (typeof m === 'string' ? m : (m as any)?.name))
    .filter((n): n is string => typeof n === 'string' && n.length > 0);
}

/** '내 주변' 검색 반경. 백엔드 기본값(3km)보다 넉넉히 잡아 결과가 비지 않게 한다. */
const NEARBY_RADIUS_M = 10000;

/** 정렬 세그먼트 순서. 필터는 정렬이 아니라 따로 붙는 버튼이다. */
const SORTS: { key: Sort; label: string }[] = [
  { key: 'curated', label: '큐레이션' },
  { key: 'recent', label: '최근' },
  { key: 'distance', label: '내 주변' },
];

type FilterOptions = { areas: string[]; moods: string[]; styles: string[] };

async function ensureLocationPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    );
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  }
  // iOS: requestAuthorization는 Promise를 반환 — await해서 권한 다이얼로그 응답까지 대기.
  const result = await Geolocation.requestAuthorization('whenInUse');
  return result === 'granted';
}

function getCurrentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    Geolocation.getCurrentPosition(
      pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      err => reject(err),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    );
  });
}

const BarListScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const tabBarSpace = useTabBarSpace();
  const navigation = useNavigation<any>();
  const [sort, setSort] = useState<Sort>('curated');
  const [bars, setBars] = useState<BarListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 필터 시트 재료. 불러오기 실패·둘 다 빈 응답이면 null → '필터' 버튼을 숨긴다(목록은 그대로).
  const [filterOptions, setFilterOptions] = useState<FilterOptions | null>(null);
  // 적용된 필터. 시트 안 선택(초안)은 BarFilterBottomSheet 가 들고 있다.
  const [filter, setFilter] = useState<BarFilter>(EMPTY_BAR_FILTER);
  const filterCount = countBarFilters(filter);
  const sheetRef = useRef<OpenBottomSheetHandle>(null);
  const barFilterRef = useRef<BarFilterBottomSheetRef>(null);
  // 정렬/필터를 빠르게 바꾸면 이전 요청 응답이 늦게 도착해 목록을 덮는다. 세대 번호로 버린다.
  const generation = useRef(0);

  useEffect(() => {
    instance
      .get('/api/v2/bars/moods')
      .then(res => {
        const data = unwrap<BarMoodsResponse>(res);
        const opts = { areas: tagNames(data?.areas), moods: tagNames(data?.moods), styles: tagNames(data?.styles) };
        setFilterOptions(opts.areas.length + opts.moods.length + opts.styles.length > 0 ? opts : null);
      })
      .catch(() => setFilterOptions(null));
  }, []);

  const fetchBars = useCallback(async (s: Sort, f: BarFilter) => {
    const gen = ++generation.current;
    const stale = () => gen !== generation.current;
    setError(null);
    setLoading(true);
    // 백엔드는 mood·style 을 각각 하나씩 받는다. 없는 키는 아예 보내지 않는다.
    const moodParam = {
      ...(f.mood ? { mood: f.mood } : {}),
      ...(f.style ? { style: f.style } : {}),
      ...(f.area ? { area: f.area } : {}),
    };
    try {
      // '내 주변'만 별도 엔드포인트를 쓴다. 백엔드가 거리순으로 정렬하고 distanceKm 를 채워준다.
      // 권한/좌표 실패는 목록 실패와 다른 사고다 — 사용자가 할 일이 다르므로 문구를 나눈다.
      if (s === 'distance') {
        const granted = await ensureLocationPermission();
        if (stale()) {return;}
        if (!granted) {
          setBars([]);
          setError('위치 권한이 필요합니다.\n설정에서 위치 접근을 허용하면 가까운 바부터 보여드려요.');
          return;
        }
        let coords: { lat: number; lng: number };
        try {
          coords = await getCurrentPosition();
        } catch {
          if (stale()) {return;}
          setBars([]);
          setError('현재 위치를 찾지 못했어요.\n실내이거나 GPS 신호가 약할 수 있어요.');
          return;
        }
        const res = await instance.get('/api/v2/bars/nearby', {
          params: { lat: coords.lat, lng: coords.lng, radiusM: NEARBY_RADIUS_M, limit: 30, ...moodParam },
        });
        if (stale()) {return;}
        setBars((res.data?.data ?? []) as BarListItem[]);
        return;
      }

      const res = await instance.get('/api/v2/bars', {
        params: { sort: s, limit: 30, ...moodParam },
      });
      if (stale()) {return;}
      setBars((res.data?.data ?? []) as BarListItem[]);
    } catch (e: any) {
      if (stale()) {return;}
      console.warn('[BarList] fetch error', e?.message ?? e);
      setError(e?.response?.data?.msg ?? '바 목록을 불러오지 못했습니다');
      setBars([]);
    } finally {
      if (!stale()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // 객체 대신 원시값을 의존성으로 — 같은 조건으로 다시 적용해도 재조회하지 않는다.
  useEffect(() => {
    fetchBars(sort, { area: filter.area, mood: filter.mood, style: filter.style });
  }, [sort, filter.area, filter.mood, filter.style, fetchBars]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchBars(sort, filter);
  };

  const clearFilter = useCallback(() => setFilter(EMPTY_BAR_FILTER), []);
  // 칩의 × — 그 조건 하나만 푼다. mood/style 이 바뀌면 위 이펙트가 다시 조회한다.
  const clearOne = useCallback((key: keyof BarFilter) => {
    setFilter(prev => ({ ...prev, [key]: null }));
  }, []);
  const activeChips = (['area', 'mood', 'style'] as const)
    .map(key => ({ key, label: filter[key] }))
    .filter((c): c is { key: 'area' | 'mood' | 'style'; label: string } => !!c.label);

  // 레시피북과 같은 처리: 시트가 떠 있는 동안 떠 있는 탭바를 숨기고(푸터 버튼을 가린다),
  // '적용하기' 없이 닫히면 시트 안 선택을 적용된 값으로 되돌린다.
  const handleSheetIndexChange = useCallback(
    (index: number) => {
      if (index === -1) {
        barFilterRef.current?.revert();
      }
      navigation.setOptions({
        tabBarStyle: index === -1 ? getFloatingTabBarStyle(insets.bottom) : { display: 'none' },
      });
    },
    [navigation, insets.bottom],
  );

  const renderRight = (item: BarListItem) => {
    // 거리는 정렬과 무관하게, 서버가 줬으면 보여준다. 1km 미만은 m 가 훨씬 잘 읽힌다.
    if (typeof item.distanceKm === 'number') {
      // 2km 안쪽은 '걸어서 몇 분'이 거리 숫자보다 바로 판단된다.
      return item.distanceKm < 2
        ? `걸어서 ${walkMinutes(item.distanceKm)}분`
        : `${item.distanceKm.toFixed(1)}km`;
    }
    if (sort === 'recent' && item.updatedAt) {
      try {
        const d = new Date(item.updatedAt);
        const days = Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
        return days === 0 ? '오늘' : `${days}일전`;
      } catch {
        return '';
      }
    }
    return '';
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
      {/* 바 도메인도 라이트로 통일됐다 → 상태바 글씨는 어둡게. 상세 화면도 같은 설정이다. */}
      <StatusBar barStyle="light-content" backgroundColor={night.ink} />
      <Text style={styles.title} accessibilityRole="header" {...koreanBreak}>오늘 밤 어떤 분위기?</Text>
      <Text style={styles.subtitle} {...koreanBreak}>
        근처에서 지금 기분에 맞는 바를 찾아드려요
      </Text>

      {/* 정렬 3개 + 필터 버튼. 작은 폰에서 넘치면 가로로 밀린다.
          flexShrink 0: 세로 레이아웃에서 가로 ScrollView 가 눌려 칩 위아래가 잘리던 이력(시뮬 확인). */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.segmentScroll, activeChips.length > 0 && styles.segmentScrollTight]}
        contentContainerStyle={styles.segmentBar}>
        {SORTS.map(({ key, label }) => {
          const on = sort === key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.segment, on && styles.segmentActive]}
              onPress={() => setSort(key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}>
              <Text style={[styles.segmentText, on && styles.segmentTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
        {filterOptions && (
          <FilterTriggerRow
            label="필터"
            count={filterCount}
            compactReset
            onPress={() => sheetRef.current?.open()}
            onReset={clearFilter}
            style={styles.filterTrigger}
          />
        )}
      </ScrollView>

      {/* 시트 밖에서는 무엇이 걸려 있는지 보이지 않았다 → 적용된 조건만 작은 칩으로. 상시 칩 줄이 아니다. */}
      {activeChips.length > 0 && (
        <View style={styles.activeRow}>
          {activeChips.map(c => (
            <TouchableOpacity
              key={c.key}
              style={styles.activeChip}
              onPress={() => clearOne(c.key)}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={`${c.label} 조건 해제`}>
              <Text style={styles.activeChipText} numberOfLines={1}>{c.label}</Text>
              <Text style={styles.activeChipX}>×</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {loading && bars.length === 0 ? (
        <SkeletonList count={5} variant="row" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => fetchBars(sort, filter)} />
      ) : bars.length === 0 ? (
        filterCount > 0 ? (
          <EmptyState
            tone="dark"
            title="조건에 맞는 바가 아직 없어요"
            description={`${[filter.area, filter.mood, filter.style].filter(Boolean).join(', ')} 조건으로는 찾지 못했어요.`}
            actionLabel="필터 해제"
            onAction={clearFilter}
            emoji="📍"
          />
        ) : (
          <EmptyState
            tone="dark"
            title={sort === 'distance' ? '근처에 등록된 바가 없어요' : '등록된 바가 없습니다'}
            description={
              sort === 'distance'
                ? `${NEARBY_RADIUS_M / 1000}km 안에서 찾지 못했어요. 큐레이션 탭을 둘러보세요.`
                : '조금 뒤에 다시 확인해주세요.'
            }
            emoji="📍"
          />
        )
      ) : (
        <FlatList
          contentContainerStyle={{ paddingBottom: tabBarSpace }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={night.accent} />}
          data={bars}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            // 이름만 나열된 텍스트 리스트였다. 바는 '분위기'로 고르는 곳인데 그걸 전혀
            // 보여주지 못했다(QA: "리스트 형태가 아닌 UX 친화적 뷰가 필요"). 서버가 내려주는
            // heroImage 를 쓰지 않고 있었으므로 사진 카드로 바꾼다.
            <TouchableOpacity
              style={styles.barCard}
              activeOpacity={0.9}
              accessibilityRole="button"
              accessibilityLabel={`${item.nameKo} 상세 보기`}
              onPress={() => navigation.navigate('BarDetailScreen', { slug: item.slug })}>
              <RemoteImage
                uri={item.heroImage}
                style={styles.barImage}
                resizeMode="cover"
                tone="dark"
                label={item.nameKo}
              />
              <View style={styles.barBody}>
                <View style={styles.barNameRow}>
                  <Text style={styles.barName} numberOfLines={1}>{item.nameKo}</Text>
                  {/* 가맹점 = QR 로 바 단톡에 들어갈 수 있는 곳. 필드가 없으면(false/undefined) 안 그린다. */}
                  {item.isPartner === true && (
                    <View style={styles.partnerBadge}>
                      <Text style={styles.partnerBadgeText}>ONZ 파트너</Text>
                    </View>
                  )}
                </View>
                {(() => {
                  const o = openStatus(item.hours);
                  return o.label ? (
                    <View style={styles.openRow}>
                      <View style={[styles.openDot, o.state === 'open' && styles.openDotOn]} />
                      <Text style={[styles.openText, o.state === 'open' && styles.openTextOn]}>{o.label}</Text>
                    </View>
                  ) : null;
                })()}
                {!!item.tagline && (
                  <Text style={styles.barTagline} numberOfLines={2} {...koreanBreak}>
                    {item.tagline}
                  </Text>
                )}
                {cardTags(item).length > 0 && (
                  <View style={styles.tagRow}>
                    {cardTags(item).map(t => (
                      <View key={t} style={styles.tag}>
                        <Text style={styles.tagText}>{t}</Text>
                      </View>
                    ))}
                  </View>
                )}
                <View style={styles.barMetaRow}>
                  <Text style={styles.barAddress} numberOfLines={1}>{item.area ?? item.address}</Text>
                  {!!renderRight(item) && (
                    <Text style={styles.barMeta}>{renderRight(item)}</Text>
                  )}
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {filterOptions && (
        <OpenBottomSheet
          ref={sheetRef}
          // 열려 있는 동안 탭바를 숨기므로 탭바를 피할 여백은 필요 없다(레시피북과 동일).
          avoidTabBar={false}
          onIndexChange={handleSheetIndexChange}
          footer={
            <FilterSheetFooter
              onReset={() => barFilterRef.current?.clear()}
              onApply={() => {
                barFilterRef.current?.apply();
                sheetRef.current?.close();
              }}
            />
          }>
          <BarFilterBottomSheet
            ref={barFilterRef}
            areas={filterOptions.areas}
            moods={filterOptions.moods}
            styles={filterOptions.styles}
            appliedValue={filter}
            onApply={setFilter}
          />
        </OpenBottomSheet>
      )}
    </View>
  );
};

// 색은 bar 팔레트, 서체는 Pretendard 로 맞춘다.
// 이 화면만 fontWeight 로 시스템 폰트를 쓰고 있어서 다른 탭과 글자 모양이 달랐다.
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: night.ink },
  title: {
    color: night.text,
    fontSize: 30,
    lineHeight: 40,
    fontFamily: fonts.displayBold,
    paddingHorizontal: space.gutter,
  },
  subtitle: {
    color: night.textDim,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    paddingHorizontal: space.gutter,
    marginTop: space.xs,
    marginBottom: space.lg,
  },
  // flexShrink 0 필수 — 빠지면 세로 레이아웃에서 눌려 칩 위아래가 잘린다(시뮬 확인).
  segmentScroll: { flexGrow: 0, flexShrink: 0, marginBottom: space.lg },
  segmentScrollTight: { marginBottom: space.sm },
  activeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    paddingHorizontal: space.gutter,
    marginBottom: space.lg,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingLeft: space.md,
    paddingRight: space.sm,
    paddingVertical: space.xs,
    borderRadius: round.pill,
    backgroundColor: night.surface,
    borderWidth: 1,
    borderColor: night.accent,
  },
  activeChipText: { color: night.text, fontSize: 12, fontFamily: fonts.medium },
  activeChipX: { color: night.textDim, fontSize: 14, lineHeight: 16, fontFamily: fonts.medium },
  // flexGrow 1: 화면이 넉넉하면 필터 버튼을 오른쪽 끝으로 민다.
  segmentBar: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.gutter,
  },
  segment: {
    minHeight: 34, // 필터 버튼(FilterTriggerRow)과 같은 높이
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: round.pill,
    backgroundColor: night.surface,
    borderWidth: 1,
    borderColor: night.line,
  },
  segmentActive: { backgroundColor: night.accent, borderColor: night.accent },
  segmentText: { color: night.textDim, fontSize: 13, lineHeight: 18, fontFamily: fonts.medium },
  // 한 줄 안에 들어가므로 FilterTriggerRow 자체 여백은 없애고 오른쪽 끝으로.
  filterTrigger: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, marginLeft: 'auto' },
  segmentTextActive: { color: night.onAccent },
  // 카드 한 장 — 테두리 없이 사진의 둥근 모서리가 카드 모양이 된다(홈·매거진과 같은 말).
  // 홈과 같은 규칙 — 테두리·배경 없이 사진이 카드 모양을 만든다.
  barCard: {
    marginHorizontal: space.gutter,
    marginBottom: space.xxl,
  },
  barImage: { width: '100%', height: 160, borderRadius: round.md },
  barBody: { paddingTop: space.md },
  barNameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  barName: { color: night.text, fontSize: 21, lineHeight: 29, fontFamily: fonts.displayBold, flexShrink: 1 },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  openDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: night.textFaint },
  openDotOn: { backgroundColor: night.accent },
  openText: { color: night.textDim, fontFamily: fonts.medium, fontSize: 13 },
  openTextOn: { color: night.text },
  partnerBadge: {
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: round.pill,
    borderWidth: 1,
    borderColor: night.accent,
  },
  partnerBadgeText: { color: night.accent, fontSize: 11, fontFamily: fonts.semibold },
  barTagline: {
    color: night.textDim,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    marginTop: space.xs,
  },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm },
  tag: {
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    borderRadius: round.pill,
    backgroundColor: night.surface,
  },
  tagText: { color: night.textDim, fontSize: 12, fontFamily: fonts.medium },
  barMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    marginTop: space.xs,
  },
  barAddress: { color: night.textDim, fontSize: 13, fontFamily: fonts.regular, flex: 1 },
  barMeta: { color: night.accent, fontSize: 13, fontFamily: fonts.medium },
  empty: { padding: 48, alignItems: 'center' },
  emptyText: { color: night.textFaint, fontSize: 14, fontFamily: fonts.regular },
  retryBtn: {
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: night.surface,
    borderRadius: round.sm,
  },
  retryText: { color: night.text, fontSize: 13, fontFamily: fonts.medium },
});

export default BarListScreen;
