import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  changeWordStatus,
  type Passage,
  type Status,
  type VocabularyWord,
} from '@/core/db/vocabulary';
import { t } from '@/i18n';
import { Action } from '@/ui/Action';
import { useReader } from '@/ui/AppState';
import { serif } from '@/ui/theme';
import { useWorkspace } from '../Workspace';
import { languageLabel, StatusChoices } from './WordFilters';

function Example({ passage }: { passage: Passage }) {
  const { colors } = useReader();
  const { open } = useWorkspace();
  const { surface, sentence, user_note, article_id, article_title, start_offset, answers } =
    passage;
  const text = [styles.body, { color: colors.title }];
  const caption = [styles.caption, { color: colors.muted }];
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <Text selectable accessibilityRole="header" style={[styles.form, { color: colors.title }]}>
        {surface}
      </Text>
      <Text
        selectable
        style={[styles.quote, { color: colors.title, borderLeftColor: colors.accent }]}
      >
        {sentence}
      </Text>
      {answers.map((answer) => (
        <View key={answer.target_language ?? ''} style={styles.group}>
          {!!answer.target_language && <Text style={caption}>{answer.target_language}</Text>}
          <Text selectable style={[styles.translation, { color: colors.accent }]}>
            {answer.translation}
          </Text>
          {!!answer.note && (
            <Text selectable style={text}>
              {answer.note}
            </Text>
          )}
        </View>
      ))}
      {!!user_note && (
        <View style={styles.group}>
          <Text style={caption}>{t.wordNote}</Text>
          <Text selectable style={text}>
            {user_note}
          </Text>
        </View>
      )}
      <View style={[styles.source, { borderTopColor: colors.stroke }]}>
        {!!article_title && <Text style={text}>{article_title}</Text>}
        {article_id && start_offset !== null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.openPassage}
            accessibilityHint={article_title ?? undefined}
            style={({ pressed }) => [styles.link, { opacity: pressed ? 0.65 : 1 }]}
            onPress={() => open(article_id, start_offset)}
          >
            <Text style={[styles.action, { color: colors.accent }]}>{t.openPassage}</Text>
            <View style={[styles.arrow, { borderColor: colors.accent }]} />
          </Pressable>
        ) : (
          <Text style={caption}>{article_id ? t.missingPassage : t.deletedArticle}</Text>
        )}
      </View>
    </View>
  );
}

type Props = {
  word: VocabularyWord | undefined;
  passageId?: string;
  back: () => void;
  changed: (key: string, status: Status) => void;
};

export function WordDetails({ word, passageId, back, changed }: Props) {
  const { colors, db, refresh } = useReader();
  const [saving, setSaving] = useState(false);
  async function changeStatus(status: Status) {
    if (!word?.id || saving || status === word.status) return;
    setSaving(true);
    try {
      await changeWordStatus(db, word.id, status);
      changed(word.key, status);
      void refresh().catch(() => undefined);
    } catch {
      Alert.alert(t.tapError);
    } finally {
      setSaving(false);
    }
  }

  const match = word?.passages.find((item) => item.id === passageId);
  const passages =
    word && match && match !== word.passages[0]
      ? [match, ...word.passages.filter((item) => item !== match)]
      : word?.passages;
  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
      accessibilityViewIsModal
      onAccessibilityEscape={back}
    >
      <View style={styles.bar}>
        <Action label={'‹  ' + t.backToWords} hint={t.backToWords} onPress={back} />
      </View>
      {word ? (
        <FlatList
          contentContainerStyle={styles.content}
          data={passages}
          ListEmptyComponent={
            <Text style={[styles.body, { color: colors.muted }]}>{t.noWordPassages}</Text>
          }
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <Example passage={item} />}
          ListHeaderComponent={
            <View style={styles.heading}>
              <Text style={[styles.caption, { color: colors.muted }]}>
                {languageLabel(word.language)}
              </Text>
              <Text
                selectable
                accessibilityRole="header"
                style={[styles.title, { color: colors.title }]}
              >
                {word.lemma}
              </Text>
              {word.status ? (
                <StatusChoices value={word.status} disabled={saving} choose={changeStatus} />
              ) : (
                <Text style={[styles.body, { color: colors.muted }]}>
                  {word.passages[0]?.article_id && word.passages[0].start_offset !== null
                    ? t.wordPendingHelp
                    : t.wordPending}
                </Text>
              )}
              <Text accessibilityRole="header" style={[styles.section, { color: colors.title }]}>
                {t.wordExamples} · {word.passages.length.toLocaleString()}
              </Text>
            </View>
          }
        />
      ) : (
        <Text accessibilityRole="alert" style={[styles.body, { color: colors.muted, padding: 24 }]}>
          {t.wordUnavailable}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingVertical: 6,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  content: {
    paddingHorizontal: 22,
    paddingBottom: 24,
    alignSelf: 'center',
    maxWidth: 720,
    width: '100%',
  },
  heading: { gap: 10, marginBottom: 14 },
  title: { fontFamily: serif, fontSize: 36, letterSpacing: -0.6 },
  section: { fontSize: 18, fontWeight: '600', marginTop: 14 },
  card: { padding: 18, gap: 12, borderRadius: 18, marginBottom: 14 },
  group: { gap: 5 },
  caption: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  body: { fontSize: 16, lineHeight: 23 },
  form: { fontFamily: serif, fontSize: 23 },
  quote: { fontFamily: serif, fontSize: 18, lineHeight: 27, borderLeftWidth: 2, paddingLeft: 12 },
  translation: { fontSize: 19, lineHeight: 25, fontWeight: '600' },
  source: { borderTopWidth: 1, paddingTop: 12, gap: 4 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  action: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  arrow: {
    height: 7,
    width: 7,
    borderTopWidth: 1.75,
    borderRightWidth: 1.75,
    transform: [{ rotate: '45deg' }],
  },
});
