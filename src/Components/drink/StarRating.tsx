// 별점. value 만 주면 표시용, onChange 를 주면 입력용(같은 별을 다시 누르면 지운다).
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { night } from '../../lib/theme';

interface Props {
  value: number | null;
  size?: number;
  onChange?: (next: number | null) => void;
}

const STARS = [1, 2, 3, 4, 5];

const StarRating: React.FC<Props> = ({ value, size = 14, onChange }) => {
  const v = value ?? 0;
  if (!onChange) {
    if (!value) { return null; }
    return (
      <Text style={[styles.star, { fontSize: size }]} accessibilityLabel={`별점 ${value}점`}>
        {STARS.map(n => (n <= v ? '★' : '☆')).join('')}
      </Text>
    );
  }
  return (
    <View style={styles.row} accessibilityRole="adjustable" accessibilityLabel={`별점 ${v}점`}>
      {STARS.map(n => (
        <TouchableOpacity
          key={n}
          onPress={() => onChange(n === v ? null : n)}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityLabel={`${n}점`}>
          <Text style={[styles.star, { fontSize: size }, n > v && styles.off]}>★</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6 },
  star: { color: night.accent },
  off: { color: night.line },
});

export default StarRating;
