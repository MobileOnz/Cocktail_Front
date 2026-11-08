// 홈 맨 위 "오늘 밤" 섹션 — 바를 찾고, 마신 잔을 남기는 앱의 첫 화면.
//
// 2026-11-08 방향: 온즈는 레시피 앱에서 "오늘 기분에 맞는 칵테일 바를 찾고, 거기서 마신 잔을
// 기록하는 앱"으로 옮긴다. 홈의 첫 줄이 레시피(오늘의 추천 칵테일)면 앱이 레시피 앱으로 읽힌다.
// 그래서 바 탭이 열려 있을 때(lib/flags.ts) 홈 맨 위를 이 섹션이 차지한다.
//
//   무드 칩      → 바 탭으로 이동하며 그 무드로 필터 (GET /api/v2/bars/moods 상위 몇 개)
//   추천 바      → 큐레이션 순 가로 카드 (GET /api/v2/bars?sort=curated)
//   잔 기록하기   → 바 없이도 남길 수 있다(집에서 마신 잔). 로그인 필요
//
// 위치 권한은 여기서 묻지 않는다. 홈에 들어오자마자 권한 팝업이 뜨면 이유를 모른 채 거절한다 —
// '내 주변'은 바 탭에서 사용자가 직접 고를 때 묻는다.
// 보조 섹션이 아니라 첫 화면이지만, 불러오기에 실패하면 조용히 접는다(아래 홈 피드는 그대로).

import React, {useCallback, useEffect, useState} from 'react';
import {ScrollView, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import instance from '../../tokenRequest/axios_interceptor';
import {unwrap} from '../../lib/api';
import {ensureLoggedIn} from '../../lib/auth';
import {fonts, fontSize, koreanBreak, night, round, space} from '../../lib/theme';
import {fontPercentage} from '../../assets/styles/FigmaScreen';
import RemoteImage from '../common/RemoteImage';
import type {BarListItem} from '../../types/api';

const MOOD_LIMIT = 6;
const BAR_LIMIT = 8;

type Tag = {name: string; count?: number} | string;
const tagName = (t: Tag) => (typeof t === 'string' ? t : t?.name);

const TonightSection: React.FC = () => {
  const navigation = useNavigation<any>();
  const [moods, setMoods] = useState<string[]>([]);
  const [bars, setBars] = useState<BarListItem[]>([]);

  useEffect(() => {
    let alive = true;
    instance
      .get('/api/v2/bars/moods')
      .then(res => {
        const data = unwrap<{moods?: Tag[]}>(res);
        const names = (data?.moods ?? []).map(tagName).filter((n): n is string => !!n);
        if (alive) {
          setMoods(names.slice(0, MOOD_LIMIT));
        }
      })
      .catch(() => {});
    instance
      .get('/api/v2/bars', {params: {sort: 'curated'}})
      .then(res => {
        const list = unwrap<BarListItem[]>(res) ?? [];
        if (alive) {
          setBars(list.slice(0, BAR_LIMIT));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const openMood = useCallback(
    (mood: string) => navigation.navigate('바', {mood}),
    [navigation],
  );
  const openBar = useCallback(
    (slug: string) => navigation.navigate('BarDetailScreen', {slug}),
    [navigation],
  );
  const logDrink = useCallback(async () => {
    if (!(await ensureLoggedIn(navigation, '잔을 기록하려면 로그인해주세요.'))) {
      return;
    }
    navigation.navigate('DrinkLogCreate');
  }, [navigation]);

  if (moods.length === 0 && bars.length === 0) {
    return null;
  }

  return (
    <View>
      <Text style={styles.title} {...koreanBreak}>
        오늘 밤, 어떤 기분이세요?
      </Text>

      {moods.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}>
          {moods.map(m => (
            <TouchableOpacity
              key={m}
              style={styles.chip}
              onPress={() => openMood(m)}
              accessibilityRole="button"
              accessibilityLabel={`${m} 분위기의 바 보기`}>
              <Text style={styles.chipText}>{m}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {bars.length > 0 && (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>지금 가볼 만한 바</Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('바')}
              accessibilityRole="button"
              accessibilityLabel="바 전체보기">
              <Text style={styles.sectionMore}>전체보기</Text>
            </TouchableOpacity>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.barRow}>
            {bars.map(b => (
              <TouchableOpacity
                key={b.slug}
                style={styles.barCard}
                activeOpacity={0.9}
                onPress={() => openBar(b.slug)}
                accessibilityRole="button"
                accessibilityLabel={`${b.nameKo} 바 보기`}>
                <RemoteImage uri={b.heroImage} style={styles.barImage} label={b.nameKo} glyphOnly />
                <Text style={styles.barName} numberOfLines={1}>
                  {b.nameKo}
                </Text>
                {!!(b.tagline || b.moods?.length) && (
                  <Text style={styles.barSub} numberOfLines={1} {...koreanBreak}>
                    {b.tagline ?? b.moods?.slice(0, 2).join(' · ')}
                  </Text>
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}

      <TouchableOpacity
        style={styles.logButton}
        onPress={logDrink}
        accessibilityRole="button"
        accessibilityLabel="오늘 마신 잔 기록하기">
        <Text style={styles.logTitle}>오늘 마신 잔 기록하기</Text>
        <Text style={styles.logSub} {...koreanBreak}>
          바에서든 집에서든, 한 잔을 남겨 두세요
        </Text>
      </TouchableOpacity>
    </View>
  );
};

export default TonightSection;

const BAR_CARD_W = 168;

const styles = StyleSheet.create({
  title: {
    marginHorizontal: space.gutter,
    marginTop: space.xl,
    fontFamily: fonts.bold,
    fontSize: fontPercentage(fontSize.xxl),
    color: night.text,
  },
  chipRow: {
    paddingHorizontal: space.gutter,
    paddingTop: space.lg,
    gap: space.sm,
  },
  chip: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: round.pill,
    backgroundColor: night.surface,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: fontPercentage(fontSize.base),
    color: night.text,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: space.gutter,
    marginTop: space.xxl,
    marginBottom: space.md,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: fontPercentage(fontSize.lg),
    color: night.text,
  },
  sectionMore: {
    fontFamily: fonts.medium,
    fontSize: fontPercentage(fontSize.sm),
    color: night.textDim,
  },
  barRow: {
    paddingHorizontal: space.gutter,
    gap: space.md,
  },
  barCard: {
    width: BAR_CARD_W,
  },
  barImage: {
    width: BAR_CARD_W,
    height: BAR_CARD_W * 1.25,
    borderRadius: round.md,
    overflow: 'hidden',
  },
  barName: {
    marginTop: space.sm,
    fontFamily: fonts.bold,
    fontSize: fontPercentage(fontSize.base),
    color: night.text,
  },
  barSub: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: fontPercentage(fontSize.sm),
    color: night.textDim,
  },
  logButton: {
    marginHorizontal: space.gutter,
    marginTop: space.xl,
    paddingVertical: space.lg,
    paddingHorizontal: space.xl,
    borderRadius: round.md,
    backgroundColor: night.accent,
  },
  logTitle: {
    fontFamily: fonts.bold,
    fontSize: fontPercentage(fontSize.md),
    color: night.onAccent,
  },
  logSub: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: fontPercentage(fontSize.sm),
    color: night.onAccent,
    opacity: 0.8,
  },
});
