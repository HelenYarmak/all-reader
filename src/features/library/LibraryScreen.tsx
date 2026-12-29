import type { SQLiteDatabase } from 'expo-sqlite';
import { expo as app } from '../../../app.json';
import { listArticles } from '@/core/db/articles';
import { localUri } from '@/core/extractor/images';
import { domain, timeLabel } from '@/core/reader';
import { Rows } from '@/ui/Rows';
import { Action } from '@/ui/Action';
import { serif } from '@/ui/theme';
import { useWorkspace } from '../Workspace';
import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { folders, type Folder } from '@/core/db/queries';
import { t } from '@/i18n';
import { useReader } from '@/ui/AppState';
import { EmptyState, Page } from '@/ui/Page';

export default function LibraryScreen() {
  const { summary, colors } = useReader();
  const [folder, setFolder] = useState<Folder>('inbox');
  const { open, add } = useWorkspace();
  const load = useCallback((db: SQLiteDatabase) => listArticles(db, folder), [folder]);
  return (
    <Page
      action={<Action primary label={t.add} onPress={add} />}
      title={t.library}
      count={summary[folder]}
    >
      <View
        accessibilityRole="tablist"
        style={[styles.folders, { backgroundColor: colors.surface }]}
      >
        {folders.map((key) => {
          const active = key === folder;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setFolder(key)}
              style={({ pressed }) => [
                styles.tab,
                {
                  backgroundColor: active ? colors.selected : 'transparent',
                  opacity: pressed ? 0.65 : 1,
                },
              ]}
            >
              <Text style={[styles.label, { color: active ? colors.accent : colors.muted }]}>
                {t[key]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Rows
        key={folder}
        load={load}
        empty={
          <EmptyState
            title={t[`${folder}Title`]}
            body={t[`${folder}Text`].replace('{app}', app.name)}
          />
        }
      >
        {(article) => (
          <Pressable
            key={article.id}
            accessibilityRole="button"
            onPress={() => open(article.id)}
            style={({ pressed }) => ({
              borderRadius: 18,
              padding: 18,
              backgroundColor: colors.surface,
              marginTop: 16,
              gap: 10,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Text
                numberOfLines={1}
                style={{ color: colors.accent, flex: 1, fontSize: 14, fontWeight: '600' }}
              >
                {!article.last_read_at ? '●  ' : ''}
                {domain(article.canonical_url)}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 14 }}>
                {new Date(article.saved_at).toLocaleDateString()}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text
                  numberOfLines={3}
                  style={{ fontFamily: serif, fontSize: 23, color: colors.title }}
                >
                  {article.title}
                </Text>
                <Text
                  numberOfLines={2}
                  style={{ fontSize: 15, lineHeight: 21, color: colors.muted }}
                >
                  {article.excerpt.replace(/\s+/g, ' ').trim()}
                </Text>
              </View>
              {article.thumbnail && (
                <Image
                  source={{ uri: localUri(article.thumbnail) }}
                  style={{ width: 76, height: 86, borderRadius: 10 }}
                />
              )}
            </View>
            <Text numberOfLines={1} style={{ fontSize: 14, color: colors.muted }}>
              {[timeLabel(article.minutes), article.author].filter(Boolean).join(' · ')}
            </Text>
            <View
              style={{
                backgroundColor: colors.stroke,
                height: 3,
                borderRadius: 2,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  height: 3,
                  backgroundColor: colors.accent,
                  width: `${article.progress * 100}%`,
                }}
              />
            </View>
          </Pressable>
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
});
