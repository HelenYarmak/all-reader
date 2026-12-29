import { Pressable, Text } from 'react-native';
import { listWords } from '@/core/db/articles';
import { t } from '@/i18n';
import { useReader } from '@/ui/AppState';
import { EmptyState, Page } from '@/ui/Page';
import { Rows } from '@/ui/Rows';
import { serif } from '@/ui/theme';
import { useWorkspace } from '../Workspace';
export default function VocabularyScreen() {
  const { summary, colors } = useReader();
  const { open } = useWorkspace();
  return (
    <Page title={t.vocabulary} count={summary.vocabulary}>
      <Rows load={listWords} empty={<EmptyState words title={t.wordsTitle} body={t.wordsText} />}>
        {(word) => (
          <Pressable
            key={word.id}
            disabled={!word.article_id || word.start_offset === null}
            accessibilityRole={word.article_id && word.start_offset !== null ? 'button' : 'text'}
            onPress={() => open(word.article_id!, word.start_offset!)}
            style={{
              backgroundColor: colors.surface,
              borderRadius: 18,
              padding: 18,
              gap: 7,
              marginBottom: 12,
            }}
          >
            <Text style={{ fontFamily: serif, fontSize: 23, color: colors.title }}>
              {word.lemma ?? word.surface}
            </Text>
            <Text style={{ fontSize: 15, color: colors.accent }}>
              {[
                word.translation ?? t.savedWord,
                word.language === 'und' ? null : word.language,
                word.status ? t[word.status] : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <Text style={{ fontSize: 16, lineHeight: 24, color: colors.muted }}>
              {word.sentence}
            </Text>
          </Pressable>
        )}
      </Rows>
    </Page>
  );
}
