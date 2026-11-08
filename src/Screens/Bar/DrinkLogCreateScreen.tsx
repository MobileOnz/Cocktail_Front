// src/Screens/Bar/DrinkLogCreateScreen.tsx
//
// 오늘 마신 잔 기록. 바에서 잔을 든 채로 10초 안에 끝나야 한다 →
//   한 화면 · 칵테일 이름만 필수 · 별점/사진/메모는 선택 · 아래 큰 '기록하기' 하나.
//
// 사진은 고르는 순간 1600px JPEG(85) 로 줄여 두고, 업로드는 '기록하기' 때 한 번에 한다.
// 고르기만 하고 취소하는 경우가 흔해서, 미리 올리면 서버에 고아 파일이 쌓인다.

import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { launchImageLibrary } from 'react-native-image-picker';
import ImageResizer from 'react-native-image-resizer';
import { fonts, koreanBreak, night, round, space } from '../../lib/theme';
import { isUnauthorized, toUserMessage, unwrap } from '../../lib/api';
import instance from '../../tokenRequest/axios_interceptor';
import { promptLogin } from '../../lib/auth';
import { useToast } from '../../Components/ToastContext';
import { RootStackParamList } from '../../Navigation/Navigation';
import CocktailPicker, { type CocktailChoice } from '../../Components/drink/CocktailPicker';
import StarRating from '../../Components/drink/StarRating';
import { VerifiedBadge } from '../../Components/drink/DrinkLogCard';
import { createDrinkLog, DRINK_MEMO_MAX, uploadDrinkPhoto } from '../../services/drinkLogApi';
import type { DrinkLogCreateRequest } from '../../types/api';

const PHOTO_MAX_PX = 1600;
const PHOTO_QUALITY = 85;

const DrinkLogCreateScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { params } = useRoute<RouteProp<RootStackParamList, 'DrinkLogCreate'>>();
  const barSlug = params?.barSlug;
  // 링크(onzcocktail://bar/:slug/log)로 들어오면 이름이 없다 → 바 정보를 받아 채운다.
  const [barName, setBarName] = useState<string | undefined>(params?.barName);
  useEffect(() => {
    if (!barSlug || params?.barName) { return; }
    let alive = true;
    instance.get(`/api/v2/bars/${barSlug}`)
      .then(res => { const d = unwrap<{ nameKo?: string }>(res); if (alive && d?.nameKo) { setBarName(d.nameKo); } })
      .catch(() => {});
    return () => { alive = false; };
  }, [barSlug, params?.barName]);
  const verified = params?.verified === true;
  const { showToast } = useToast();

  const [choice, setChoice] = useState<CocktailChoice | null>(null);
  const [draft, setDraft] = useState<CocktailChoice | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [memo, setMemo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const picked = choice ?? draft;
  const canSubmit = picked !== null && !submitting;

  const pickPhoto = useCallback(() => {
    launchImageLibrary({ mediaType: 'photo', selectionLimit: 1 }, async response => {
      const asset = response.assets?.[0];
      if (response.didCancel || !asset?.uri) { return; }
      try {
        const resized = await ImageResizer.createResizedImage(
          asset.uri, PHOTO_MAX_PX, PHOTO_MAX_PX, 'JPEG', PHOTO_QUALITY,
        );
        setPhotoUri(resized.uri);
      } catch {
        Alert.alert('오류', '사진을 불러오지 못했어요.');
      }
    });
  }, []);

  const submit = async () => {
    if (!picked || submitting) { return; }
    setSubmitting(true);
    try {
      const body: DrinkLogCreateRequest = {};
      if (barSlug) { body.barSlug = barSlug; }
      if (picked.kind === 'listed') { body.cocktailId = picked.id; } else { body.customName = picked.name; }
      if (rating) { body.rating = rating; }
      const m = memo.trim();
      if (m) { body.memo = m; }
      if (photoUri) { body.photoUrl = await uploadDrinkPhoto(photoUri); }
      await createDrinkLog(body);
      showToast('기록했어요. 나의 잔 기록에서 볼 수 있어요');
      navigation.goBack();
    } catch (e) {
      setSubmitting(false);
      if (isUnauthorized(e)) {
        promptLogin(navigation, '잔을 기록하려면 로그인해주세요.');
        return;
      }
      Alert.alert('오류', toUserMessage(e, '기록하지 못했어요.'));
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={night.ink} />
      <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="뒤로 가기">
          <Text style={styles.backText}>←</Text>
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.title}>오늘 마신 잔</Text>
          {barName ? <Text style={styles.subtitle} numberOfLines={1}>{barName}</Text> : null}
        </View>
        {verified && <VerifiedBadge />}
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>칵테일</Text>
          <CocktailPicker value={choice} onChange={setChoice} onDraftChange={setDraft} />

          <Text style={styles.label}>별점 <Text style={styles.optional}>(선택)</Text></Text>
          <StarRating value={rating} size={34} onChange={setRating} />

          <Text style={styles.label}>사진 <Text style={styles.optional}>(선택)</Text></Text>
          {photoUri ? (
            <View style={styles.photoWrap}>
              <Image source={{ uri: photoUri }} style={styles.photo} />
              <TouchableOpacity
                style={styles.photoRemove}
                onPress={() => setPhotoUri(null)}
                accessibilityRole="button"
                accessibilityLabel="사진 빼기">
                <Text style={styles.photoRemoveText}>✕</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.photo, styles.photoAdd]}
              onPress={pickPhoto}
              accessibilityRole="button"
              accessibilityLabel="사진 추가">
              <Text style={styles.photoAddText}>＋</Text>
            </TouchableOpacity>
          )}

          <Text style={styles.label}>메모 <Text style={styles.optional}>(선택)</Text></Text>
          <TextInput
            style={styles.memo}
            value={memo}
            onChangeText={setMemo}
            placeholder="한 줄 남기기"
            placeholderTextColor={night.textFaint}
            multiline
            maxLength={DRINK_MEMO_MAX}
            textAlignVertical="top"
          />
          <Text style={styles.counter}>{memo.length}/{DRINK_MEMO_MAX}</Text>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
          <TouchableOpacity
            style={[styles.submit, !canSubmit && styles.submitDisabled]}
            onPress={submit}
            disabled={!canSubmit}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSubmit }}>
            {submitting ? (
              <ActivityIndicator color={night.onAccent} />
            ) : (
              <Text style={[styles.submitText, !canSubmit && styles.submitTextDisabled]} {...koreanBreak}>기록하기</Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

const PHOTO_SIZE = 96;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: night.ink },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    gap: space.sm,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  backText: { color: night.text, fontSize: 20 },
  headerText: { flex: 1 },
  title: { color: night.text, fontFamily: fonts.semibold, fontSize: 18 },
  subtitle: { color: night.textFaint, fontFamily: fonts.regular, fontSize: 13, marginTop: 2 },
  body: { paddingHorizontal: space.gutter, paddingBottom: space.xxl },
  label: {
    color: night.textDim,
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  photoWrap: { width: PHOTO_SIZE },
  photo: { width: PHOTO_SIZE, height: PHOTO_SIZE, borderRadius: round.sm },
  photoAdd: {
    backgroundColor: night.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: night.line,
    borderStyle: 'dashed',
  },
  photoAddText: { color: night.textDim, fontSize: 28, fontFamily: fonts.light },
  photoRemove: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 24,
    height: 24,
    borderRadius: round.pill,
    backgroundColor: night.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRemoveText: { color: night.text, fontSize: 12 },
  memo: {
    minHeight: 80,
    backgroundColor: night.surface,
    borderRadius: round.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md,
    color: night.text,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  counter: { alignSelf: 'flex-end', color: night.textFaint, fontFamily: fonts.regular, fontSize: 12, marginTop: space.xs },
  footer: { paddingHorizontal: space.gutter, paddingTop: space.md, backgroundColor: night.ink },
  submit: {
    height: 56,
    borderRadius: round.sm,
    backgroundColor: night.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 액센트를 흐리게 하면 탁한 갈색이 된다 → 비활성은 면/글자 토큰으로 따로 칠한다.
  submitDisabled: { backgroundColor: night.surfaceHigh },
  submitTextDisabled: { color: night.textFaint },
  optional: { color: night.textFaint, fontFamily: fonts.regular },
  submitText: { color: night.onAccent, fontFamily: fonts.bold, fontSize: 17 },
});

export default DrinkLogCreateScreen;
