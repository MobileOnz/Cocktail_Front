// FilterSheetParts.tsx
//
// 필터 바텀시트들이 같이 쓰는 조각 — 섹션 제목, 태그 칩, 하단 '초기화 / 적용하기' 버튼.
// 레시피북(FilterBottomSheet + AllCocktailScreen)에 있던 것을 그대로 옮겼다(스타일 값 동일).
// 바 탭 필터 시트(BarFilterBottomSheet)도 같은 생김새여야 해서 한 곳으로 모았다.
import React from 'react';
import {Platform, Pressable, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
// 푸터는 원래 레시피북에서 paper Text 로 그려졌다 — 글자 렌더가 달라지지 않게 그대로 쓴다.
import {Text as PaperText} from 'react-native-paper';
import MIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import {colors, koreanBreak, night} from '../../lib/theme';
import {heightPercentage} from '../../assets/styles/FigmaScreen';

export const FilterSection = ({
  title,
  last = false,
  children,
}: {
  title: string;
  /** 마지막 섹션은 푸터에 가리지 않게 아래를 더 띄운다. */
  last?: boolean;
  children: React.ReactNode;
}) => (
  <View style={[styles.section, last && styles.sectionLast]}>
    <Text style={styles.sectionTitle} {...koreanBreak}>
      {title}
    </Text>
    <View style={styles.tagGroup}>{children}</View>
  </View>
);

export const FilterTag = ({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) => (
  <TouchableOpacity
    style={[styles.tag, selected && styles.tagSelected]}
    onPress={onPress}
    activeOpacity={0.8}
    accessibilityRole="button"
    accessibilityState={{selected}}>
    <Text style={[styles.tagText, selected && styles.tagTextSelected]}>{label}</Text>
  </TouchableOpacity>
);

export const FilterSheetFooter = ({
  onReset,
  onApply,
}: {
  onReset: () => void;
  onApply: () => void;
}) => (
  <View style={styles.footer}>
    <Pressable
      style={styles.resetButton}
      onPress={onReset}
      accessibilityRole="button"
      accessibilityLabel="초기화">
      <MIcon name="refresh" size={20} color="#444" style={styles.resetIcon} />
      <PaperText style={styles.resetText}>초기화</PaperText>
    </Pressable>

    <Pressable
      style={styles.applyButton}
      onPress={onApply}
      accessibilityRole="button"
      accessibilityLabel="적용하기">
      <PaperText style={styles.applyText}>적용하기</PaperText>
    </Pressable>
  </View>
);

const styles = StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  sectionLast: {
    marginBottom: 60,
  },
  sectionTitle: {
    fontFamily: 'Pretendard-Regular',
    fontSize: 15,
    color: '#1B1B1B',
    marginBottom: 10,
  },
  tagGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tag: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    backgroundColor: colors.bg,
  },
  tagSelected: {
    backgroundColor: '#111111',
    borderColor: '#111111',
  },
  tagText: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 13,
    color: '#333333',
  },
  tagTextSelected: {
    color: '#FFFFFF',
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: night.ink,
    borderTopWidth: 1,
    borderTopColor: night.line,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: {
          width: 0,
          height: -2,
        },
        shadowOpacity: 0.08,
        shadowRadius: 4,
      },
      android: {
        elevation: 5,
      },
    }),
  },
  resetButton: {
    flex: 1,
    flexDirection: 'row',
    height: heightPercentage(50),
    borderRadius: 12,
    borderWidth: 1,
    borderColor: night.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetIcon: {
    marginRight: 4,
    transform: [{scaleX: -1}],
  },
  applyButton: {
    flex: 2,
    height: heightPercentage(50),
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: night.accent,
  },
  resetText: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    color: night.textDim,
  },
  applyText: {
    fontFamily: 'Pretendard-Medium',
    fontSize: 14,
    color: night.onAccent,
  },
});
