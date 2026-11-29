// flags.ts — 빌드에 포함은 되어 있으나 아직 내보내지 않는 기능의 스위치.
//
// 코드를 지웠다 되살리는 대신 여기서 켜고 끈다. 껐을 때 무엇이 보이는지도
// 함께 정해 둔다 — 꺼진 기능이 빈 화면이나 에러로 새어 나가지 않게 하려는 것이다.

import {useSyncExternalStore} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * 바 탭.
 *
 * false 인 동안 탭은 사라지지 않고 '준비 중' 화면을 그린다. 탭 자체를 숨기면
 * 하단 탭이 4개에서 3개로 줄어 레이아웃이 통째로 달라진다. 자리는 지키고 내용만 바꾼다.
 *
 * 값의 출처 (2026-11-08~):
 *   서버 GET /api/v2/app/version 의 barTabEnabled (서버 env ONZ_BAR_TAB_ENABLED).
 *   바 데이터가 실서비스 수준이 되면 서버에서 켠다 — 앱 재심사가 필요 없다.
 *   받은 값은 AsyncStorage 에 캐시해 다음 실행의 첫 화면부터 쓴다.
 *   한 번도 받은 적이 없으면(첫 실행·오프라인·옛 서버) false.
 *   Debug 빌드(__DEV__)는 개발용으로 항상 켜 둔다.
 */
const STORAGE_KEY = 'flags.barTabEnabled';

let barTabEnabled = __DEV__;
const listeners = new Set<() => void>();

function setBarTab(next: boolean) {
  if (__DEV__ || next === barTabEnabled) {
    return;
  }
  barTabEnabled = next;
  listeners.forEach(l => l());
}

/** 앱 시작 시 한 번. 지난 실행에서 받아 둔 값을 복원한다. */
export function hydrateFlags(): void {
  AsyncStorage.getItem(STORAGE_KEY)
    .then(v => {
      if (v !== null) {
        setBarTab(v === 'true');
      }
    })
    .catch(() => {});
}

/** 서버에서 받은 값을 반영하고 캐시한다. 값이 없으면(옛 서버) 건드리지 않는다. */
export function applyServerFlags(flags: {barTabEnabled?: unknown}): void {
  if (typeof flags.barTabEnabled !== 'boolean') {
    return;
  }
  setBarTab(flags.barTabEnabled);
  AsyncStorage.setItem(STORAGE_KEY, String(flags.barTabEnabled)).catch(() => {});
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** 컴포넌트 밖에서 읽을 때. */
export function getBarTabEnabled(): boolean {
  return barTabEnabled;
}

export function useBarTabEnabled(): boolean {
  return useSyncExternalStore(subscribe, getBarTabEnabled);
}
