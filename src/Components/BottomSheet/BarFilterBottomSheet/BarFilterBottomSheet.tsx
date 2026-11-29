// BarFilterBottomSheet.tsx
//
// 바 탭 필터 시트의 본문 — 동네 / 분위기 / 스타일.
// 동네는 2026-11-15 추가: 바를 동네 단위로 촘촘히 채우는 전략(논현·신사, 성수)이라 '어느 동네에서'가 첫 질문이다.
// 레시피북 필터(FilterBottomSheet)와 같은 칩·섹션 조각(FilterSheetParts)을 쓰고,
// 바깥 껍데기(OpenBottomSheet + FilterSheetFooter)도 화면 쪽에서 똑같이 씌운다.
//
// 백엔드는 mood·style 을 각각 하나씩만 받는다 → 섹션마다 단일 선택, 다시 누르면 해제.
// 시트 안의 선택은 '적용하기' 전까지 초안(draft)이다. 목록은 적용해야 바뀐다.
import React, {forwardRef, useEffect, useImperativeHandle, useState} from 'react';
import {View} from 'react-native';
import {FilterSection, FilterTag} from '../FilterSheetParts';

export type BarFilter = {
  area: string | null;
  mood: string | null;
  style: string | null;
};

export const EMPTY_BAR_FILTER: BarFilter = {area: null, mood: null, style: null};

export const countBarFilters = (f: BarFilter): number =>
  (f.area ? 1 : 0) + (f.mood ? 1 : 0) + (f.style ? 1 : 0);

export type BarFilterBottomSheetRef = {
  /** 선택을 전부 비운다(적용은 아직). 푸터 '초기화'. */
  clear: () => void;
  /** 적용된 값으로 되돌린다. 적용 없이 시트를 닫았을 때. */
  revert: () => void;
  /** 지금 선택을 onApply 로 넘긴다. */
  apply: () => void;
};

type Props = {
  areas?: string[];
  moods: string[];
  styles: string[];
  /** 지금 목록에 걸려 있는 값. revert 의 기준점이자 시트를 열 때의 초기 선택. */
  appliedValue: BarFilter;
  onApply: (value: BarFilter) => void;
};

const BarFilterBottomSheet = forwardRef<BarFilterBottomSheetRef, Props>(
  ({areas = [], moods, styles: styleOptions, appliedValue, onApply}, ref) => {
    const [draft, setDraft] = useState<BarFilter>(appliedValue);

    // 시트 밖(목록 위 X, 빈 화면의 '필터 해제')에서 적용값이 바뀌면 초안도 따라간다.
    useEffect(() => {
      setDraft({area: appliedValue.area, mood: appliedValue.mood, style: appliedValue.style});
    }, [appliedValue.area, appliedValue.mood, appliedValue.style]);

    useImperativeHandle(
      ref,
      () => ({
        clear: () => setDraft(EMPTY_BAR_FILTER),
        revert: () => setDraft(appliedValue),
        apply: () => onApply(draft),
      }),
      [appliedValue, draft, onApply],
    );

    const toggle = (key: keyof BarFilter, value: string) =>
      setDraft(prev => ({...prev, [key]: prev[key] === value ? null : value}));

    return (
      <View style={{paddingHorizontal: 20, paddingTop: 16}}>
        {areas.length > 0 && (
          <FilterSection title="동네" last={moods.length + styleOptions.length === 0}>
            {areas.map(a => (
              <FilterTag
                key={a}
                label={a}
                selected={draft.area === a}
                onPress={() => toggle('area', a)}
              />
            ))}
          </FilterSection>
        )}
        {moods.length > 0 && (
          <FilterSection title="분위기" last={styleOptions.length === 0}>
            {moods.map(m => (
              <FilterTag
                key={m}
                label={m}
                selected={draft.mood === m}
                onPress={() => toggle('mood', m)}
              />
            ))}
          </FilterSection>
        )}
        {styleOptions.length > 0 && (
          <FilterSection title="스타일" last>
            {styleOptions.map(s => (
              <FilterTag
                key={s}
                label={s}
                selected={draft.style === s}
                onPress={() => toggle('style', s)}
              />
            ))}
          </FilterSection>
        )}
      </View>
    );
  },
);

export default BarFilterBottomSheet;
