// 기록 카드의 "…" 메뉴. 내 기록이면 삭제, 남의 기록이면 신고·차단. 모두 한 번 더 확인받는다.
// 차단은 앱스토어 가이드라인 1.2(UGC 는 신고와 사용자 차단을 함께 제공) 요건이다.
import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useToast } from '../ToastContext';
import { ensureLoggedIn, promptLogin } from '../../lib/auth';
import { isUnauthorized, toUserMessage } from '../../lib/api';
import { blockDrinkLogAuthor, deleteDrinkLog, reportDrinkLog } from '../../services/drinkLogApi';
import type { DrinkLog } from '../../types/api';

type Navigate = { navigate: (screen: string, params?: object) => void };

/**
 * @param onRemoved 화면에서 기록을 뺄 때(삭제했거나 작성자를 차단했을 때) 부른다.
 * @param onBlocked 작성자를 차단한 뒤. 같은 작성자의 다른 기록도 빠지도록 목록을 다시 받는 데 쓴다.
 */
export function useDrinkLogActions(
  navigation: Navigate,
  onRemoved: (id: number) => void,
  onBlocked?: () => void,
) {
  const { showToast } = useToast();

  const fail = useCallback((e: unknown, fallback: string) => {
    if (isUnauthorized(e)) {
      promptLogin(navigation, '로그인이 만료됐어요. 다시 로그인해주세요.');
      return;
    }
    Alert.alert('오류', toUserMessage(e, fallback));
  }, [navigation]);

  const confirmDelete = useCallback((log: DrinkLog) => {
    Alert.alert('이 기록을 삭제할까요?', undefined, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDrinkLog(log.id);
            onRemoved(log.id);
            showToast('삭제했어요');
          } catch (e) {
            fail(e, '삭제하지 못했어요.');
          }
        },
      },
    ]);
  }, [fail, onRemoved, showToast]);

  const confirmBlock = useCallback((log: DrinkLog) => {
    Alert.alert('이 사람을 차단할까요?', '이 사람의 기록이 더 이상 보이지 않아요. 신고도 함께 접수돼요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '차단',
        style: 'destructive',
        onPress: async () => {
          try {
            await blockDrinkLogAuthor(log.id);
            onRemoved(log.id);
            onBlocked?.();
            showToast('차단했어요');
          } catch (e) {
            fail(e, '차단하지 못했어요.');
          }
        },
      },
    ]);
  }, [fail, onBlocked, onRemoved, showToast]);

  const confirmReport = useCallback((log: DrinkLog) => {
    Alert.alert('이 기록을 신고할까요?', '부적절한 사진이나 내용은 검토 후 가려져요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '신고',
        style: 'destructive',
        onPress: async () => {
          try {
            await reportDrinkLog(log.id);
            showToast('신고했어요');
          } catch (e) {
            fail(e, '신고하지 못했어요.');
          }
        },
      },
    ]);
  }, [fail, showToast]);

  const openOthers = useCallback(async (log: DrinkLog) => {
    if (!(await ensureLoggedIn(navigation, '신고하거나 차단하려면 로그인해주세요.'))) { return; }
    Alert.alert('이 기록', undefined, [
      { text: '신고하기', onPress: () => confirmReport(log) },
      { text: '이 사람 차단하기', style: 'destructive', onPress: () => confirmBlock(log) },
      { text: '취소', style: 'cancel' },
    ]);
  }, [confirmBlock, confirmReport, navigation]);

  return useCallback((log: DrinkLog) => {
    if (log.mine) { confirmDelete(log); } else { openOthers(log); }
  }, [confirmDelete, openOthers]);
}
