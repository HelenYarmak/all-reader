import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from 'expo-router';
import {
  readVocabulary,
  searchVocabulary,
  type Filters,
  type VocabularyWord,
} from '@/core/db/vocabulary';
import { t } from '@/i18n';
import { Action } from '@/ui/Action';
import { useReader } from '@/ui/AppState';
import { EmptyState, PageHeader } from '@/ui/Page';
import { serif } from '@/ui/theme';
import { WordDetails } from './WordDetails';
import { languageLabel, WordFilters } from './WordFilters';

type Result = ReturnType<typeof searchVocabulary>[number];

function WordRow({ result, open }: { result: Result; open: () => void }) {
  const { colors } = useReader();
  const { word, passage, answer } = result;
  const status = word.status ? t[word.status] : t.wordPending;
  const language = languageLabel(word.language);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[word.lemma, answer?.translation, language, status]
        .filter(Boolean)
        .join(' · ')}
      onPress={open}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? colors.selected : colors.surface },
      ]}
    >
      <View style={styles.row}>
        <Text style={[styles.meta, { color: colors.muted }]}>{language}</Text>
        {word.passages.length > 1 && (
          <Text style={[styles.meta, { color: colors.muted }]}>
            {t.wordExamples} · {word.passages.length.toLocaleString()}
          </Text>
        )}
      </View>
      <View style={styles.row}>
        <Text numberOfLines={2} style={[styles.lemma, { color: colors.title }]}>
          {word.lemma}
        </Text>
        <View
          style={[
            styles.badge,
            { backgroundColor: word.status ? colors.selected : colors.background },
          ]}
        >
          <Text style={[styles.meta, { color: word.status ? colors.accent : colors.muted }]}>
            {status}
          </Text>
        </View>
      </View>
      {!!answer && (
        <Text numberOfLines={2} style={[styles.translation, { color: colors.accent }]}>
          {answer.translation}
        </Text>
      )}
      <Text numberOfLines={2} style={[styles.sentence, { color: colors.muted }]}>
        {passage?.sentence ?? t.noWordPassages}
      </Text>
    </Pressable>
  );
}

type Selection = { key: string; passageId?: string };
export default function VocabularyScreen() {
  const { db, colors, revision, summary } = useReader();
  const [words, setWords] = useState<VocabularyWord[] | null>();
  const [attempt, retry] = useState(0);
  const [filters, setFilters] = useState<Filters>({ query: '' });
  const [selection, select] = useState<Selection>();

  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    let stopped = false;
    readVocabulary(db).then(
      (items) => {
        if (!stopped) setWords(items);
      },
      () => {
        if (!stopped) setWords(null);
      },
    );
    return () => {
      stopped = true;
    };
  }, [db, revision, attempt, focused]);

  useEffect(() => {
    if (!focused || !selection) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      select(undefined);
      return true;
    });
    return () => subscription.remove();
  }, [focused, selection]);

  const languages = useMemo(
    () =>
      Array.from(new Set(words?.map((word) => word.language))).sort((a, b) =>
        languageLabel(a).localeCompare(languageLabel(b)),
      ),
    [words],
  );
  const results = useMemo(() => searchVocabulary(words ?? [], filters), [words, filters]);
  // A previously untranslated passage can acquire a word ID while its article
  // is open. Follow it into the new group when the reader closes.
  const current =
    selection &&
    (words?.find((word) => word.key === selection.key) ??
      words?.find((word) => word.passages.some((p) => p.id === selection.passageId)));

  function empty() {
    if (words === undefined)
      return <ActivityIndicator style={styles.empty} color={colors.accent} />;
    if (words === null)
      return (
        <View style={styles.empty}>
          <Text accessibilityRole="alert" style={{ color: colors.title }}>
            {t.loadError}
          </Text>
          <Action
            label={t.retry}
            onPress={() => {
              setWords(undefined);
              retry((n) => n + 1);
            }}
          />
        </View>
      );
    if (!words.length) return <EmptyState words title={t.wordsTitle} body={t.wordsText} />;
    return (
      <View style={styles.empty}>
        <Text accessibilityRole="header" style={[styles.noMatches, { color: colors.title }]}>
          {t.noWordMatches}
        </Text>
        <Text style={[styles.sentence, { color: colors.muted, textAlign: 'center' }]}>
          {t.noWordMatchesHelp}
        </Text>
        <Action
          label={t.resetWordFilters}
          onPress={() => {
            Keyboard.dismiss();
            setFilters({ query: '' });
          }}
        />
      </View>
    );
  }

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={['top', 'left', 'right']}
    >
      <View style={{ flex: 1 }}>
        <FlatList
          accessibilityElementsHidden={!!selection}
          importantForAccessibility={selection ? 'no-hide-descendants' : 'auto'}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.content}
          data={results}
          keyExtractor={(result) => result.word.key}
          ListHeaderComponent={
            <>
              <PageHeader
                title={t.vocabulary}
                count={words ? results.length : summary.vocabulary}
              />
              {!!words?.length && (
                <WordFilters filters={filters} languages={languages} change={setFilters} />
              )}
            </>
          }
          ListEmptyComponent={empty()}
          renderItem={({ item }) => (
            <WordRow
              result={item}
              open={() => {
                Keyboard.dismiss();
                select({ key: item.word.key, passageId: item.passage?.id });
              }}
            />
          )}
        />
        {selection && (
          <WordDetails
            word={current}
            passageId={selection.passageId}
            back={() => select(undefined)}
            changed={(key, status) =>
              setWords(
                (items) =>
                  items?.map((item) => (item.key === key ? { ...item, status } : item)) ?? items,
              )
            }
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingTop: 20,
    paddingHorizontal: 24,
    paddingBottom: 24,
    alignSelf: 'center',
    maxWidth: 720,
    width: '100%',
  },
  card: { borderRadius: 18, padding: 18, gap: 7, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  meta: { fontSize: 14, fontWeight: '500', flexShrink: 1 },
  lemma: { flex: 1, fontFamily: serif, fontSize: 25 },
  badge: { borderRadius: 15, paddingVertical: 5, paddingHorizontal: 10, maxWidth: '50%' },
  translation: { fontSize: 17, fontWeight: '500', lineHeight: 23 },
  sentence: { fontSize: 16, lineHeight: 23 },
  empty: { alignItems: 'center', paddingTop: 28, gap: 10 },
  noMatches: { fontFamily: serif, fontSize: 24, textAlign: 'center' },
});
