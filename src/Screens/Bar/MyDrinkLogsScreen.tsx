// src/Screens/Bar/MyDrinkLogsScreen.tsx
//
// 마이 → 나의 잔 기록. 커서 페이지네이션으로 /api/v2/me/drink-logs 조회(최신순).
// VisitedBarsScreen 과 같은 구조(plain axios + useState).

import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import RemoteImage from '../../Components/common/RemoteImage';
import EmptyState from '../../Components/common/EmptyState';
import ErrorState from '../../Components/common/ErrorState';
import StarRating from '../../Components/drink/StarRating';
import { VerifiedBadge } from '../../Components/drink/DrinkLogCard';
import { useDrinkLogActions } from '../../Components/drink/useDrinkLogActions';
import { fonts, koreanBreak, night, round, space } from '../../lib/theme';
import { formatDate } from '../../lib/date';
import { toUserMessage } from '../../lib/api';
import { fetchMyDrinkLogs } from '../../services/drinkLogApi';
import type { DrinkLog } from '../../types/api';

const PAGE_SIZE = 20;

const MyDrinkLogsScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const [items, setItems] = useState<DrinkLog[]>([]);
  const [total, setTotal] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(async (next: number | null) => {
    setError(null);
    try {
      const page = await fetchMyDrinkLogs(next, PAGE_SIZE);
      setItems(prev => (next === null ? page.items : [...prev, ...page.items]));
      setCursor(page.nextCursor);
      setTotal(page.total);
    } catch (e) {
      setError(toUserMessage(e, '기록을 불러오지 못했어요.'));
    } finally {
      setLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { fetchPage(null); }, [fetchPage]);

  const onDeleted = useCallback((id: number) => {
    setItems(prev => prev.filter(l => l.id !== id));
    setTotal(t => Math.max(0, t - 1));
  }, []);
  const openMore = useDrinkLogActions(navigation, onDeleted);

  const onEndReached = () => {
    if (loading || loadingMore || refreshing || cursor === null) { return; }
    setLoadingMore(true);
    fetchPage(cursor);
  };

  const renderItem = ({ item }: { item: DrinkLog }) => (
    <View style={styles.row}>
      <RemoteImage
        uri={item.photoUrl ?? item.cocktailImage}
        style={styles.thumb}
        resizeMode="cover"
        tone="dark"
        glyphSize={22}
        glyphOnly
        accessibilityLabel={item.cocktailName}
      />
      <View style={styles.rowBody}>
        <Text style={styles.name} numberOfLines={1} {...koreanBreak}>{item.cocktailName}</Text>
        {item.barSlug ? (
          <TouchableOpacity
            onPress={() => navigation.navigate('BarDetailScreen', { slug: item.barSlug })}
            accessibilityRole="link">
            <Text style={styles.barLink} numberOfLines={1}>{item.barName ?? '바'} ›</Text>
          </TouchableOpacity>
        ) : (
          <Text style={styles.meta}>집에서</Text>
        )}
        <View style={styles.metaRow}>
          <StarRating value={item.rating} size={12} />
          <Text style={styles.meta}>{formatDate(item.createdAt)}</Text>
          {item.verified && <VerifiedBadge />}
        </View>
      </View>
      <TouchableOpacity
        onPress={() => openMore(item)}
        style={styles.more}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="button"
        accessibilityLabel="기록 삭제">
        <Text style={styles.moreText}>…</Text>
      </TouchableOpacity>
    </View>
  );

  const renderBody = () => {
    if (loading) {
      return <ActivityIndicator style={styles.loader} color={night.accent} />;
    }
    if (error && items.length === 0) {
      return <ErrorState tone="dark" message={error} onRetry={() => { setLoading(true); fetchPage(null); }} />;
    }
    return (
      <FlatList
        data={items}
        keyExtractor={item => String(item.id)}
        renderItem={renderItem}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); fetchPage(null); }}
            tintColor={night.accent}
          />
        }
        ListEmptyComponent={
          <EmptyState
            tone="dark"
            emoji="🍸"
            title="아직 기록한 잔이 없어요"
            description="바에서 마신 잔이나 집에서 만든 잔을 남겨보세요"
            actionLabel="바 둘러보기"
            onAction={() => navigation.navigate('BottomTabNavigator', { screen: '바' })}
          />
        }
        ListFooterComponent={loadingMore ? <ActivityIndicator style={styles.footerLoader} color={night.accent} /> : null}
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
      />
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" backgroundColor={night.ink} />
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="뒤로 가기">
          <Text style={styles.backText}>←</Text>
        </TouchableOpacity>
        <Text style={styles.title}>나의 잔 기록</Text>
        {!loading && <Text style={styles.count}>{total}잔</Text>}
      </View>
      {renderBody()}
    </View>
  );
};

const THUMB = 64;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: night.ink },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    gap: space.sm,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  backText: { color: night.text, fontSize: 20 },
  title: { flex: 1, color: night.text, fontFamily: fonts.semibold, fontSize: 18 },
  count: { color: night.accent, fontFamily: fonts.semibold, fontSize: 15 },
  loader: { marginTop: space.xxxl },
  footerLoader: { marginVertical: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.gutter,
    paddingVertical: space.md,
    gap: space.md,
  },
  thumb: { width: THUMB, height: THUMB, borderRadius: round.sm, backgroundColor: night.surfaceHigh },
  rowBody: { flex: 1, gap: 3 },
  name: { color: night.text, fontFamily: fonts.semibold, fontSize: 15 },
  barLink: { color: night.textDim, fontFamily: fonts.medium, fontSize: 13 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  meta: { color: night.textFaint, fontFamily: fonts.regular, fontSize: 12 },
  more: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  moreText: { color: night.textDim, fontSize: 18, fontFamily: fonts.bold },
});

export default MyDrinkLogsScreen;
