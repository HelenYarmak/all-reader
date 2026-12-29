import { useRef, useState } from 'react';
import { FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { languages, t } from '@/i18n';
import { Action } from '@/ui/Action';
import { useReader } from '@/ui/AppState';
import { serif } from '@/ui/theme';

type Props = {
  value: string;
  onChange: (language: string) => void;
  onClose: () => void;
};

// A custom target is persisted and sent to a provider. Accept names and
// language tags, excluding control characters and token-like pasted values.
function customLanguage(raw: string) {
  const name = raw.trim();
  if (name.length < 2 || name.length > 60) return '';
  if (/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/.test(raw))
    return '';
  if (/sk[-_](?:ant-|proj-|[a-z0-9_-]{12,})|[a-z]{24}|^bearer /i.test(name)) return '';
  const languageName = /^[a-z\u00c0-\uffef][a-z\u00c0-\uffef'() -]*$/i.test(name);
  const languageCode = /^[a-z]{2,3}(?:[-_][a-z0-9]{2,8}){1,4}$/i.test(name);
  return languageName || languageCode ? name : '';
}

export function LanguagePicker({ value, onChange, onClose }: Props) {
  const { colors } = useReader();
  const [query, setQuery] = useState('');
  const list = useRef<FlatList<string>>(null);
  const selected =
    languages.find((name) => name.toLowerCase() === value.trim().toLowerCase()) ??
    customLanguage(value);
  const search = query.trim().toLowerCase();
  const options = selected
    ? [selected, ...languages.filter((name) => name !== selected)]
    : languages;
  const results = options.filter((name) => name.toLowerCase().includes(search));
  const custom = results.some((name) => name.toLowerCase() === search) ? '' : customLanguage(query);

  function choose(name: string) {
    Keyboard.dismiss();
    onChange(name);
  }
  function close() {
    Keyboard.dismiss();
    onClose();
  }

  return (
    <View style={styles.container} onAccessibilityEscape={close}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.title }]}>
          {t.chooseLanguage}
        </Text>
        <Action label="✕" hint={t.close} onPress={close} />
      </View>
      <TextInput
        style={[
          styles.search,
          { color: colors.title, backgroundColor: colors.background, borderColor: colors.stroke },
        ]}
        value={query}
        onChangeText={(text) => {
          setQuery(text);
          list.current?.scrollToOffset({ offset: 0, animated: false });
        }}
        placeholder={t.searchLanguages}
        placeholderTextColor={colors.muted}
        accessibilityLabel={t.searchLanguages}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        maxLength={60}
        clearButtonMode="while-editing"
        returnKeyType="search"
      />
      <FlatList
        ref={list}
        data={results}
        keyExtractor={(name) => name}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        accessibilityRole="radiogroup"
        renderItem={({ item }) => {
          const checked = item === selected;
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel={item}
              accessibilityState={{ checked }}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed || checked ? colors.selected : 'transparent' },
              ]}
              onPress={() => choose(item)}
            >
              <Text
                style={{
                  flex: 1,
                  fontSize: 17,
                  color: checked ? colors.accent : colors.title,
                  fontWeight: checked ? '600' : '400',
                }}
              >
                {item}
              </Text>
              {checked && <Text style={{ fontSize: 18, color: colors.accent }}>✓</Text>}
            </Pressable>
          );
        }}
        ListFooterComponent={
          custom ? (
            <Action
              label={t.useLanguage.replace('{language}', custom)}
              onPress={() => choose(custom)}
            />
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 650,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 6,
  },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 4 },
  title: { flex: 1, fontFamily: serif, fontSize: 23 },
  search: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
});
