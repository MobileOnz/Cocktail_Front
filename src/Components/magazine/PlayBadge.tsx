// PlayBadge.tsx — 영상 글 카드의 사진 위에 얹는 재생 표시. #169
// 부모(사진을 감싼 View)가 position 기준이 된다. 터치는 카드가 받도록 통과시킨다.
import React from 'react';
import {StyleSheet, View} from 'react-native';

interface Props {
  /** 원 지름(pt). 홈 가로 카드는 작게, 목록 카드는 크게. */
  size?: number;
}

const PlayBadge = ({size = 44}: Props) => {
  const tri = Math.round(size * 0.36);
  return (
    <View style={styles.center} pointerEvents="none">
      <View
        style={[styles.circle, {width: size, height: size, borderRadius: size / 2}]}
        accessible
        accessibilityLabel="영상">
        {/* 삼각형은 테두리 트릭으로 그린다(아이콘 폰트·SVG 없이). 시각 중심을 맞추려 살짝 오른쪽으로. */}
        <View
          style={{
            marginLeft: Math.round(tri * 0.22),
            width: 0,
            height: 0,
            borderTopWidth: tri / 2,
            borderBottomWidth: tri / 2,
            borderLeftWidth: tri * 0.86,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
            borderLeftColor: '#FFFFFF',
          }}
        />
      </View>
    </View>
  );
};

export default PlayBadge;

const styles = StyleSheet.create({
  center: {...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center'},
  circle: {
    backgroundColor: 'rgba(13, 8, 18, 0.55)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
