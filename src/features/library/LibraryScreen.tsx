import type { SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { expo as app } from '../../../app.json';
import { continueReading, searchArticles } from '@/core/db/library';
import { folders, type Folder } from '@/core/db/queries';
import { t } from '@/i18n';
import { Action } from '@/ui/Action';
import { useReader } from '@/ui/AppState';
import { EmptyState, Page } from '@/ui/Page';
import { Rows } from '@/ui/Rows';
import { useWorkspace } from '../Workspace';
import { ArticleCard, ContinueBar } from './ArticleCard';

export default function LibraryScreen() {
  const { summary, colors } = useReader();
  const { add } = useWorkspace();
  const [folder, setFolder] = useState<Folder>('inbox');
  const [menu, setMenu] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [focused, setFocused] = useState(false);
  const active = summary.inbox + summary.later;
  const query = search.trim();
  useEffect(() => {
    if (!query) return;
    const timer = setTimeout(() => setTerm(query), 180);
    return () => clearTimeout(timer);
  }, [query]);
  function updateSearch(text: string) {
    setMenu(null);
    setSearch(text);
    if (!text.trim()) setTerm('');
  }
  const load = useCallback(
    (db: SQLiteDatabase) => searchArticles(db, folder, term),
    [folder, term],
  );
  return (
    <Page
      action={
        <Action
          primary
          label={t.add}
          onPress={() => {
            Keyboard.dismiss();
            setMenu(null);
            add();
          }}
        />
      }
      title={t.library}
      count={summary[folder]}
    >
      {active > 0 && !query && (
        <Rows load={continueReading} empty={null}>
          {(article) => <ContinueBar key={article.id} article={article} />}
        </Rows>
      )}
      <View
        accessibilityRole="tablist"
        style={[styles.folders, { backgroundColor: colors.surface }]}
      >
        {folders.map((key) => {
          const selected = key === folder;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => {
                Keyboard.dismiss();
                setMenu(null);
                setFolder(key);
              }}
              style={({ pressed }) => [
                styles.tab,
                {
                  backgroundColor: selected ? colors.selected : 'transparent',
                  opacity: pressed ? 0.65 : 1,
                },
              ]}
            >
              <Text style={[styles.label, { color: selected ? colors.accent : colors.muted }]}>
                {t[key]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {(active + summary.archive > 0 || search !== '') && (
        <View style={[styles.search, { borderColor: focused ? colors.accent : colors.stroke }]}>
          <View style={[styles.lens, { borderColor: colors.muted }]} accessibilityElementsHidden>
            <View style={[styles.handle, { backgroundColor: colors.muted }]} />
          </View>
          <TextInput
            accessibilityLabel={t.searchArticles}
            value={search}
            onChangeText={updateSearch}
            onFocus={() => {
              setFocused(true);
              setMenu(null);
            }}
            onBlur={() => setFocused(false)}
            placeholder={t.searchArticles}
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect={false}
            spellCheck={false}
            maxLength={160}
            returnKeyType="search"
            style={[styles.input, { color: colors.title }]}
          />
          {!!search && (
            <Action label="✕" hint={t.clearArticleSearch} onPress={() => updateSearch('')} />
          )}
        </View>
      )}
      <Rows
        key={folder}
        load={load}
        empty={
          term ? (
            <View style={styles.empty}>
              <Text
                accessibilityRole="header"
                accessibilityLiveRegion="polite"
                style={[styles.noResults, { color: colors.title }]}
              >
                {t.noArticleMatches}
              </Text>
              <Text style={[styles.help, { color: colors.muted }]}>{t.noArticleMatchesHelp}</Text>
              <Action label={t.clearSearch} onPress={() => updateSearch('')} />
            </View>
          ) : (
            <EmptyState
              title={t[`${folder}Title`]}
              body={t[`${folder}Text`].replace('{app}', app.name)}
            />
          )
        }
      >
        {(article) => (
          <ArticleCard
            key={article.id}
            article={article}
            expanded={menu === article.id}
            onExpand={(shown) => {
              Keyboard.dismiss();
              setMenu(shown ? article.id : null);
            }}
          />
        )}
      </Rows>
    </Page>
  );
}

const styles = StyleSheet.create({
  folders: { flexDirection: 'row', borderRadius: 16, padding: 4 },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    borderRadius: 12,
    paddingVertical: 8,
  },
  label: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  search: {
    marginTop: 14,
    paddingLeft: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
  },
  lens: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.8,
    marginBottom: 3,
    marginRight: 3,
  },
  handle: {
    position: 'absolute',
    width: 7,
    height: 2,
    borderRadius: 2,
    bottom: -3,
    right: -5,
    transform: [{ rotate: '45deg' }],
  },
  input: { flex: 1, minHeight: 46, paddingVertical: 9, paddingRight: 8, fontSize: 16 },
  empty: { alignItems: 'center', paddingHorizontal: 10, paddingVertical: 32, gap: 10 },
  noResults: { fontSize: 19, fontWeight: '600', textAlign: 'center' },
  help: { fontSize: 16, lineHeight: 23, textAlign: 'center', maxWidth: 310 },
});
