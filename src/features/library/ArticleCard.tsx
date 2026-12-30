import { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Card } from '@/core/db/articles';
import { deleteArticle, moveArticle, type Reading } from '@/core/db/library';
import { folders, type Folder } from '@/core/db/queries';
import { localUri, removeImages } from '@/core/extractor/images';
import { domain, timeLabel } from '@/core/reader';
import { t } from '@/i18n';
import { useReader } from '@/ui/AppState';
import { serif } from '@/ui/theme';
import { useWorkspace } from '../Workspace';
import { browse } from '../reader/Options';

function duration({ minutes, progress }: Reading) {
  if (progress <= 0 || progress >= 1) return timeLabel(minutes);
  const left = Math.max(1, Math.ceil(minutes - minutes * progress));
  return t.minutesLeft.replace('{n}', String(left));
}

function percent(progress: number) {
  if (progress === 1) return '100%';
  return Math.min(99, Math.round(progress * 100)) + '%';
}

function Progress({ value }: { value: number }) {
  const { colors } = useReader();
  return (
    <View style={[styles.track, { backgroundColor: colors.stroke }]}>
      <View style={{ flex: 1, backgroundColor: colors.accent, width: `${value * 100}%` }} />
    </View>
  );
}

export function ContinueBar({ article }: { article: Reading }) {
  const { colors } = useReader();
  const { open } = useWorkspace();
  const detail = duration(article) + ' · ' + percent(article.progress);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[t.continueReading, article.title, detail].join(', ')}
      onPress={() => open(article.id)}
      style={({ pressed }) => [
        styles.resume,
        { backgroundColor: colors.selected, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={styles.resumeHeader}>
        <Text style={[styles.source, { color: colors.accent }]}>{t.continueReading}</Text>
        <Text style={[styles.meta, { color: colors.title }]}>{detail}</Text>
      </View>
      <Text numberOfLines={1} style={[styles.headline, { color: colors.title }]}>
        {article.title}
      </Text>
      <Progress value={article.progress} />
    </Pressable>
  );
}

const moveLabels: Record<Folder, string> = {
  inbox: t.moveToInbox,
  later: t.moveToLater,
  archive: t.moveToArchive,
};

type Props = {
  article: Card;
  expanded: boolean;
  onExpand: (shown: boolean) => void;
};

export function ArticleCard({ article, expanded, onExpand }: Props) {
  const { colors, db, refresh } = useReader();
  const { open, replace } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const { id, title, canonical_url: url, author, thumbnail, progress, last_read_at } = article;
  const source = domain(url);
  const date = new Date(article.saved_at).toLocaleDateString();
  const details = [duration(article), author].filter(Boolean).join(' · ');
  const label = [
    title,
    source,
    date,
    details,
    last_read_at == null ? t.unreadArticle : percent(progress),
  ].join(', ');
  const options = t.articleOptions.replace('{title}', () => title);

  async function change(write: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    onExpand(false);
    try {
      await write();
      await refresh();
    } catch {
      Alert.alert(t.articleChangeFailed, t.saveHelp);
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    Alert.alert(t.delete, title + '\n\n' + t.deleteHelp, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.delete,
        style: 'destructive',
        onPress: () => change(async () => removeImages(await deleteArticle(db, id))),
      },
    ]);
  }

  function item(label: string, action: () => void) {
    return (
      <Pressable
        key={label}
        accessibilityRole="button"
        onPress={action}
        disabled={busy}
        style={({ pressed }) => [
          styles.action,
          { backgroundColor: pressed ? colors.selected : 'transparent' },
        ]}
      >
        <Text style={[styles.option, { color: label === t.delete ? colors.title : colors.accent }]}>
          {label}
        </Text>
      </Pressable>
    );
  }

  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface }]}
      onAccessibilityEscape={() => onExpand(false)}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={busy}
        onPress={() => {
          onExpand(false);
          open(id);
        }}
        style={({ pressed }) => [styles.body, { opacity: pressed || busy ? 0.65 : 1 }]}
      >
        <View style={styles.byline}>
          {last_read_at == null && (
            <View style={[styles.dot, { backgroundColor: colors.accent }]} />
          )}
          <Text numberOfLines={1} style={[styles.source, { flex: 1, color: colors.accent }]}>
            {source}
          </Text>
          <Text style={[styles.meta, { color: colors.muted }]}>{date}</Text>
        </View>
        <View style={styles.story}>
          <View style={styles.content}>
            <Text numberOfLines={3} style={[styles.headline, { color: colors.title }]}>
              {title}
            </Text>
            {!expanded && (
              <Text numberOfLines={2} style={[styles.excerpt, { color: colors.muted }]}>
                {article.excerpt.replace(/\s+/g, ' ').trim()}
              </Text>
            )}
          </View>
          {!expanded && thumbnail && (
            <Image accessible={false} source={{ uri: localUri(thumbnail) }} style={styles.image} />
          )}
        </View>
        {!expanded && (
          <>
            <View style={styles.detail}>
              <Text numberOfLines={1} style={[styles.meta, { color: colors.muted, flex: 1 }]}>
                {details}
              </Text>
              {progress > 0 && (
                <Text style={[styles.meta, { color: colors.accent }]}>{percent(progress)}</Text>
              )}
            </View>
            <Progress value={progress} />
          </>
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={options}
        accessibilityState={{ expanded, disabled: busy }}
        disabled={busy}
        onPress={() => onExpand(!expanded)}
        style={({ pressed }) => [
          styles.more,
          { backgroundColor: pressed || expanded ? colors.selected : 'transparent' },
        ]}
      >
        <Text style={[styles.dots, { color: colors.accent }]}>{expanded ? '✕' : '•••'}</Text>
      </Pressable>
      {expanded && (
        <View style={[styles.menu, { borderColor: colors.stroke }]}>
          {folders
            .filter((folder) => folder !== article.folder)
            .map((folder) =>
              item(moveLabels[folder], () => change(() => moveArticle(db, id, folder))),
            )}
          {url &&
            item(t.original, () => {
              onExpand(false);
              browse(url);
            })}
          {url &&
            item(t.again, () => {
              onExpand(false);
              replace(id, url);
            })}
          {item(t.delete, confirmDelete)}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  resume: { padding: 16, gap: 9, borderRadius: 18, marginBottom: 16 },
  resumeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  card: { borderRadius: 18, marginTop: 16 },
  body: { padding: 18, gap: 11 },
  byline: { flexDirection: 'row', alignItems: 'center', paddingRight: 36, gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  source: { fontSize: 14, fontWeight: '600' },
  story: { flexDirection: 'row', gap: 12 },
  content: { flex: 1, gap: 6 },
  headline: { fontFamily: serif, fontSize: 23, letterSpacing: -0.2 },
  excerpt: { fontSize: 15, lineHeight: 21 },
  image: { width: 76, height: 86, borderRadius: 10 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: { fontSize: 14, fontVariant: ['tabular-nums'] },
  more: {
    position: 'absolute',
    right: 5,
    top: 5,
    width: 44,
    minHeight: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { fontSize: 18, fontWeight: '600' },
  menu: { marginHorizontal: 12, borderTopWidth: 1, paddingVertical: 6 },
  action: {
    minHeight: 46,
    paddingHorizontal: 8,
    paddingVertical: 10,
    justifyContent: 'center',
    borderRadius: 10,
  },
  option: { fontSize: 16, fontWeight: '600' },
});
