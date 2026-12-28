import { t } from '@/i18n';
import { useReader } from '@/ui/AppState';
import { EmptyState, Page } from '@/ui/Page';

export default function VocabularyScreen() {
  const { summary } = useReader();
  return (
    <Page title={t.vocabulary} count={summary.vocabulary}>
      <EmptyState words title={t.wordsTitle} body={t.wordsText} />
    </Page>
  );
}
