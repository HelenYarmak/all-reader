import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { statuses, type Filters, type Status } from '@/core/db/vocabulary';
import { t } from '@/i18n';
import { Action } from '@/ui/Action';
import { useReader } from '@/ui/AppState';

function displayNames() {
  try {
    return new Intl.DisplayNames(undefined, { type: 'language' });
  } catch {
    // Some mobile runtimes provide only a subset of Intl.
    return undefined;
  }
}
const names = displayNames();
export function languageLabel(code: string) {
  if (code === 'und') return t.unknownLanguage;
  try {
    return names?.of(code) ?? code.toUpperCase();
  } catch {
    return code;
  }
}

type Option<T> = { value: T; label: string };
type ChoicesProps<T> = {
  label: string;
  options: Option<T>[];
  selected: T;
  choose: (value: T) => void;
  disabled?: boolean;
};
function Choices<T extends string | undefined>({
  label,
  options,
  selected,
  choose,
  disabled,
}: ChoicesProps<T>) {
  const { colors } = useReader();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choices}>
      {options.map((option) => {
        const active = selected === option.value;
        return (
          <Pressable
            key={option.value ?? ''}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => choose(option.value)}
            style={({ pressed }) => [
              styles.choice,
              {
                backgroundColor: active ? colors.selected : colors.surface,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Text
              style={{
                fontWeight: active ? '600' : '400',
                fontSize: 15,
                color: active ? colors.accent : colors.title,
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const statusOptions = statuses.map((value) => ({ value, label: t[value] }));
export function StatusChoices({
  value,
  choose,
  disabled,
}: {
  value: Status;
  choose: (value: Status) => void;
  disabled: boolean;
}) {
  return (
    <Choices
      options={statusOptions}
      label={t.wordStatus}
      selected={value}
      choose={choose}
      disabled={disabled}
    />
  );
}

type Props = {
  filters: Filters;
  languages: string[];
  change: (next: Filters) => void;
};

export function WordFilters({ filters, languages, change }: Props) {
  const { colors } = useReader();
  const [expanded, setExpanded] = useState<'language' | 'status'>();
  const { query, language, status } = filters;
  const labels = {
    language: language ? languageLabel(language) : t.allLanguages,
    status: status ? (status === 'pending' ? t.wordPending : t[status]) : t.allStatuses,
  };
  return (
    <View style={styles.filters}>
      <View
        style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.stroke }]}
      >
        <TextInput
          value={query}
          onChangeText={(value) => change({ ...filters, query: value })}
          onFocus={() => setExpanded(undefined)}
          accessibilityLabel={t.searchWords}
          placeholder={t.searchWords}
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          maxLength={500}
          style={[styles.input, { color: colors.title }]}
        />
        {!!query && (
          <Action
            label="✕"
            hint={t.clearSearch}
            onPress={() => change({ ...filters, query: '' })}
          />
        )}
      </View>
      <View style={styles.row}>
        {(['language', 'status'] as const).map((field) => {
          const active = expanded === field;
          const color = active || filters[field] ? colors.accent : colors.title;
          return (
            <Pressable
              key={field}
              accessibilityRole="button"
              accessibilityLabel={labels[field]}
              accessibilityHint={field === 'language' ? t.wordLanguage : t.wordStatus}
              accessibilityState={{ expanded: active }}
              style={({ pressed }) => [
                styles.trigger,
                {
                  borderColor: active ? colors.accent : colors.stroke,
                  backgroundColor: filters[field] ? colors.selected : colors.background,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
              onPress={() => {
                Keyboard.dismiss();
                setExpanded(active ? undefined : field);
              }}
            >
              <Text style={{ fontSize: 15, flexShrink: 1, fontWeight: '500', color }}>
                {labels[field]}
              </Text>
              <View
                style={[
                  styles.arrow,
                  { borderColor: color, transform: [{ rotate: active ? '225deg' : '45deg' }] },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
      {expanded === 'language' && (
        <Choices
          label={t.wordLanguage}
          options={[
            { value: undefined, label: t.allLanguages },
            ...languages.map((value) => ({ value, label: languageLabel(value) })),
          ]}
          selected={language}
          choose={(language) => {
            change({ ...filters, language });
            setExpanded(undefined);
          }}
        />
      )}
      {expanded === 'status' && (
        <Choices<Filters['status']>
          label={t.wordStatus}
          options={[
            { value: undefined, label: t.allStatuses },
            ...statusOptions,
            { value: 'pending', label: t.wordPending },
          ]}
          selected={status}
          choose={(status) => {
            change({ ...filters, status });
            setExpanded(undefined);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { gap: 10, marginBottom: 18 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 15,
    borderWidth: 1,
    paddingLeft: 14,
    paddingRight: 4,
  },
  input: { minHeight: 48, flex: 1, fontSize: 16, paddingVertical: 10 },
  row: { flexDirection: 'row', gap: 10 },
  trigger: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  arrow: {
    borderBottomWidth: 1.75,
    borderRightWidth: 1.75,
    width: 7,
    height: 7,
    marginRight: 2,
    marginBottom: 3,
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: {
    minHeight: 44,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 22,
  },
});
