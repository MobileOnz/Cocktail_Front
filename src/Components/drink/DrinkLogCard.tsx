// 바 상세 '여기서 마신 잔' 가로 카드 한 장.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import RemoteImage from '../common/RemoteImage';
import StarRating from './StarRating';
import { card, fonts, koreanBreak, night, round, space } from '../../lib/theme';
import type { DrinkLog } from '../../types/api';

interface Props {
  log: DrinkLog;
  onMore: (log: DrinkLog) => void;
}

export const CARD_WIDTH = 150;

const DrinkLogCard: React.FC<Props> = ({ log, onMore }) => (
  <View style={styles.card}>
    <View>
      <RemoteImage
        uri={log.photoUrl ?? log.cocktailImage}
        style={styles.img}
        resizeMode="cover"
        tone="dark"
        glyphSize={28}
        accessibilityLabel={log.cocktailName}
      />
      {log.verified && <VerifiedBadge style={styles.badgePos} />}
      <TouchableOpacity
        style={styles.more}
        onPress={() => onMore(log)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel={log.mine ? '기록 삭제' : '기록 신고 또는 차단'}>
        <Text style={styles.moreText}>…</Text>
      </TouchableOpacity>
    </View>
    <Text style={styles.name} numberOfLines={2} {...koreanBreak}>{log.cocktailName}</Text>
    <StarRating value={log.rating} size={12} />
  </View>
);

export const VerifiedBadge: React.FC<{ style?: object }> = ({ style }) => (
  <View style={[styles.badge, style]}>
    <Text style={styles.badgeText}>방문 인증</Text>
  </View>
);

const styles = StyleSheet.create({
  card: { width: CARD_WIDTH },
  img: { width: CARD_WIDTH, height: CARD_WIDTH, borderRadius: card.borderRadius, backgroundColor: night.surfaceHigh },
  badgePos: { position: 'absolute', left: space.sm, bottom: space.sm },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: round.pill,
    backgroundColor: night.accent,
  },
  badgeText: { color: night.onAccent, fontSize: 11, fontFamily: fonts.semibold },
  more: {
    position: 'absolute',
    top: space.xs,
    right: space.xs,
    width: 28,
    height: 28,
    borderRadius: round.pill,
    backgroundColor: 'rgba(13, 8, 18, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: { color: night.text, fontSize: 16, lineHeight: 18, fontFamily: fonts.bold },
  name: { color: night.text, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, marginTop: space.sm, marginBottom: 2 },
});

export default DrinkLogCard;
