// 칵테일 고르기. 이름을 치면 목록에서 바로 찾아 주고, 없으면 친 그대로 '목록에 없는 잔'으로 쓴다.
//
// 10초 안에 끝나야 하므로 별도 화면/시트를 열지 않는다. 입력창 아래에 후보를 몇 개만 깐다.
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { fonts, night, round, space } from '../../lib/theme';
import { fetchCocktailNames, type CocktailName } from '../../services/drinkLogApi';

export type CocktailChoice =
  | { kind: 'listed'; id: number; name: string }
  | { kind: 'custom'; name: string };

interface Props {
  value: CocktailChoice | null;
  onChange: (next: CocktailChoice | null) => void;
  /**
   * 후보를 누르지 않고 친 채로 '기록하기'를 눌러도 되게, 지금 입력이 뜻하는 선택을 알려준다.
   * 이름이 목록과 정확히 같으면 listed, 아니면 custom, 비었으면 null.
   */
  onDraftChange?: (draft: CocktailChoice | null) => void;
}

const MAX_SUGGESTIONS = 5;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');
/** 한글 호환 자모(ㄱ–ㅣ, U+3131–U+318E)만으로 된 입력 — 조합 중인 글자라 아직 이름이 아니다. */
const JAMO_ONLY = /^[\u3131-\u318E\s]+$/;
/** '목록에 없는 잔'으로 받아도 되는 입력인가. 한 글자·자모만 친 상태로는 기록이 생기지 않게 한다. */
const isCustomName = (s: string) => s.length >= 2 && !JAMO_ONLY.test(s);

const CocktailPicker: React.FC<Props> = ({ value, onChange, onDraftChange }) => {
  const [names, setNames] = useState<CocktailName[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let alive = true;
    // 목록을 못 받아도 직접 입력으로 기록할 수 있다 → 실패는 조용히 넘긴다.
    fetchCocktailNames().then(n => { if (alive) { setNames(n); } }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const q = norm(query);
  const suggestions = useMemo(() => {
    if (!q) { return []; }
    const starts: CocktailName[] = [];
    const contains: CocktailName[] = [];
    for (const c of names) {
      const n = norm(c.name);
      const en = c.nameEn ? norm(c.nameEn) : '';
      if (n.startsWith(q) || en.startsWith(q)) { starts.push(c); } else if (n.includes(q) || en.includes(q)) { contains.push(c); }
    }
    return [...starts, ...contains].slice(0, MAX_SUGGESTIONS);
  }, [names, q]);

  const exact = useMemo(() => (q ? names.find(c => norm(c.name) === q) : undefined), [names, q]);
  const trimmed = query.trim();
  const customOk = isCustomName(trimmed);

  useEffect(() => {
    if (!onDraftChange) { return; }
    if (exact) { onDraftChange({ kind: 'listed', id: exact.id, name: exact.name }); }
    else { onDraftChange(customOk ? { kind: 'custom', name: trimmed } : null); }
  }, [exact, trimmed, customOk, onDraftChange]);

  if (value) {
    return (
      <View style={styles.selected}>
        <View style={styles.selectedText}>
          <Text style={styles.selectedName} numberOfLines={1}>{value.name}</Text>
          {value.kind === 'custom' && <Text style={styles.customTag}>목록에 없는 잔</Text>}
        </View>
        <TouchableOpacity
          onPress={() => { onChange(null); setQuery(''); }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="다시 고르기">
          <Text style={styles.clear}>바꾸기</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View>
      <TextInput
        style={styles.input}
        value={query}
        onChangeText={setQuery}
        placeholder="어떤 잔을 마셨나요?"
        placeholderTextColor={night.textFaint}
        autoFocus
        returnKeyType="done"
        maxLength={60}
        onSubmitEditing={() => {
          if (exact) { onChange({ kind: 'listed', id: exact.id, name: exact.name }); }
          else if (customOk) { onChange({ kind: 'custom', name: trimmed }); }
        }}
      />
      {suggestions.map(c => (
        <TouchableOpacity
          key={c.id}
          style={styles.row}
          onPress={() => onChange({ kind: 'listed', id: c.id, name: c.name })}
          accessibilityRole="button">
          <Text style={styles.rowText} numberOfLines={1}>{c.nameEn ? `${c.name} · ${c.nameEn}` : c.name}</Text>
        </TouchableOpacity>
      ))}
      {customOk && !exact && (
        <TouchableOpacity
          style={styles.row}
          onPress={() => onChange({ kind: 'custom', name: trimmed })}
          accessibilityRole="button">
          <Text style={styles.rowCustom} numberOfLines={1}>‘{trimmed}’ 목록에 없는 잔으로 기록</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  input: {
    backgroundColor: night.surface,
    borderRadius: round.sm,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    color: night.text,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  row: {
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: night.line,
  },
  rowText: { color: night.text, fontFamily: fonts.regular, fontSize: 15 },
  rowCustom: { color: night.accent, fontFamily: fonts.medium, fontSize: 15 },
  selected: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: night.surface,
    borderRadius: round.sm,
    borderWidth: 1,
    borderColor: night.accent,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
  },
  selectedText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  selectedName: { flexShrink: 1, color: night.text, fontFamily: fonts.semibold, fontSize: 16 },
  customTag: { color: night.textFaint, fontFamily: fonts.regular, fontSize: 12 },
  clear: { color: night.textDim, fontFamily: fonts.medium, fontSize: 14 },
});

export default CocktailPicker;
