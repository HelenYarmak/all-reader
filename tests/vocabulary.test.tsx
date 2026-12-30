import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  finishTap,
  readArticle,
  rememberTap,
  removeOccurrence,
  saveArticle,
  updateOccurrence,
} from '@/core/db/articles';
import { migrate } from '@/core/db/migrations';
import { readVocabulary, searchVocabulary } from '@/core/db/vocabulary';
import { pastedArticle } from '@/core/extractor/content';
import VocabularyScreen from '@/features/vocabulary/VocabularyScreen';
import { languageLabel } from '@/features/vocabulary/WordFilters';
import { t } from '@/i18n';
import { palettes } from '@/ui/theme';
import { openTestDb } from './database';

jest.mock('expo-crypto', () => ({
  randomUUID: () => process.getBuiltinModule('node:crypto').randomUUID(),
}));
jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('@/ui/AppState', () => ({ useReader: () => mockReader }));
jest.mock('@/features/Workspace', () => ({ useWorkspace: () => ({ open: mockOpen }) }));

const mockOpen = jest.fn();
let fixture: ReturnType<typeof openTestDb>;
let mockReader: {
  db: ReturnType<typeof openTestDb>['db'];
  revision: number;
  summary: { vocabulary: number };
  colors: typeof palettes.dark;
  refresh: () => Promise<void>;
};

beforeEach(async () => {
  jest.clearAllMocks();
  fixture = openTestDb();
  mockReader = {
    db: fixture.db,
    revision: 0,
    summary: { vocabulary: 0 },
    colors: palettes.dark,
    refresh: async () => {},
  };
  await migrate(fixture.db);
});
afterEach(() => fixture.sql.close());

async function saved(
  id: string,
  title: string,
  sentence: string,
  surface: string,
  language: string | null = 'en',
) {
  const body = { ...pastedArticle(sentence, title)!, language };
  await saveArticle(fixture.db, id, null, body, []);
  const { article } = await readArticle(fixture.db, id);
  return rememberTap(fixture.db, article, { surface, sentence, start: sentence.indexOf(surface) });
}

async function examples() {
  const { db } = fixture;
  const first = await saved('a', 'City life', 'She ran a small café.', 'ran');
  await finishTap(db, first.id, 'en', 'French', {
    lemma: 'run',
    translation: 'dirigeait',
    note: 'Une entreprise.',
  });
  await finishTap(db, first.id, 'en', 'Spanish', {
    lemma: 'run',
    translation: 'dirigía',
    note: 'Gestionaba el café.',
  });
  await updateOccurrence(db, first.id, { user_note: 'Керувала' });
  const next = await saved('b', 'On the trail', 'Running is fun.', 'Running');
  await finishTap(db, next.id, 'en', 'French', {
    lemma: 'run',
    translation: 'courir',
    note: 'Faire du sport.',
  });
  return { first, next };
}

const press = (label: string) => fireEvent.press(screen.getByText(label));
const search = (text: string) => fireEvent.changeText(screen.getByLabelText(t.searchWords), text);

test('search finds the matching passage, including historic translations, inflections and both kinds of note', async () => {
  await examples();
  const words = await readVocabulary(fixture.db);
  expect(words).toHaveLength(1);
  expect(words[0]?.passages).toHaveLength(2);
  expect(searchVocabulary(words, { query: '' })[0]?.answer?.translation).toBe('courir');
  for (const query of ['RAN', '  CAFE ', 'КЕРУВАЛА', 'dirigia', 'gestionaba', 'City life']) {
    expect(searchVocabulary(words, { query })[0]?.passage?.surface).toBe('ran');
  }
  expect(searchVocabulary(words, { query: 'entreprise' })[0]?.answer?.translation).toBe(
    'dirigeait',
  );
  expect(searchVocabulary(words, { query: '%' })).toHaveLength(0);
});

test('same lemma in two source languages and identical pending selections stay distinct', async () => {
  await examples();
  const other = await saved('c', 'En ville', 'Un run en ville.', 'run', 'fr');
  await finishTap(fixture.db, other.id, 'fr', 'English', { lemma: 'run', translation: 'jog' });
  await saved('d', 'Clip one', 'One more run.', 'run', null);
  await saved('e', 'Clip two', 'The last run.', 'run', null);
  const words = await readVocabulary(fixture.db);
  expect(searchVocabulary(words, { query: 'RUN' })).toHaveLength(4);
  expect(searchVocabulary(words, { query: 'run', language: 'fr', status: 'new' })).toHaveLength(1);
  expect(
    searchVocabulary(words, { query: 'run', language: 'und', status: 'pending' }),
  ).toHaveLength(2);
});

test('the list combines search with language and status filters and clears a no-results state', async () => {
  await examples();
  const other = await saved('c', 'A la maison', 'La maison rouge.', 'maison', 'fr');
  await finishTap(fixture.db, other.id, 'fr', 'English', { lemma: 'maison', translation: 'house' });
  await updateOccurrence(fixture.db, other.id, { status: 'known' });
  await render(<VocabularyScreen />);
  await screen.findByText('run');
  await press(t.allLanguages);
  await fireEvent.press(screen.getByRole('radio', { name: languageLabel('en') }));
  expect(screen.queryByText('maison')).toBeNull();
  await search('dirigeait');
  expect(screen.getByText('dirigeait')).toBeTruthy();
  await press(t.allStatuses);
  await fireEvent.press(screen.getByRole('radio', { name: t.known }));
  expect(screen.getByText(t.noWordMatches)).toBeTruthy();
  await press(t.resetWordFilters);
  expect(screen.getByLabelText(t.searchWords).props.value).toBe('');
  expect(screen.getByText('maison')).toBeTruthy();
  expect(screen.getByText('run')).toBeTruthy();
});

test('details show every passage, open the exact position including zero, and update the status across passages', async () => {
  await examples();
  await render(<VocabularyScreen />);
  await fireEvent.press(await screen.findByText('run'));
  for (const value of [
    'City life',
    'She ran a small café.',
    'On the trail',
    'Running is fun.',
    'ran',
    'Running',
    'Керувала',
    'Gestionaba el café.',
    'Une entreprise.',
    'courir',
    'dirigía',
    'dirigeait',
  ]) {
    expect(screen.getByText(value)).toBeTruthy();
  }
  const jumps = screen.getAllByRole('button', { name: t.openPassage });
  await fireEvent.press(jumps[0]!);
  expect(mockOpen).toHaveBeenLastCalledWith('b', 0);
  await fireEvent.press(jumps[1]!);
  expect(mockOpen).toHaveBeenLastCalledWith('a', 4);
  await fireEvent.press(screen.getByRole('radio', { name: t.learning }));
  expect(screen.getByRole('radio', { name: t.learning, checked: true })).toBeTruthy();
  expect((await readArticle(fixture.db, 'a')).marks[0]?.status).toBe('learning');
  expect((await readArticle(fixture.db, 'b')).marks[0]?.status).toBe('learning');
  await fireEvent.press(screen.getByLabelText(t.backToWords));
  expect(screen.getByText(t.learning)).toBeTruthy();
});

test('deleted and unlocatable passages retain their saved sentences and have no misleading jump action', async () => {
  await examples();
  await fixture.db.runAsync("DELETE FROM articles WHERE id='a'");
  await saveArticle(
    fixture.db,
    'b',
    null,
    pastedArticle('A different story.', 'Revised title')!,
    [],
    true,
  );
  await render(<VocabularyScreen />);
  await fireEvent.press(await screen.findByText('run'));
  expect(screen.getByText(t.deletedArticle)).toBeTruthy();
  expect(screen.getByText(t.missingPassage)).toBeTruthy();
  expect(screen.getByText('She ran a small café.')).toBeTruthy();
  expect(screen.getByText('Running is fun.')).toBeTruthy();
  expect(screen.getByText('Revised title')).toBeTruthy();
  expect(screen.queryByLabelText(t.openPassage)).toBeNull();
  await press(t.known);
  expect((await readVocabulary(fixture.db))[0]?.status).toBe('known');
});

test('pending details follow a newly translated selection and handle removal from the reader', async () => {
  const pending = await saved('a', 'Clip', 'Just testing.', 'testing', null);
  const { rerender } = await render(<VocabularyScreen />);
  await fireEvent.press(await screen.findByText('testing'));
  expect(screen.getByText(t.wordPendingHelp)).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
  await finishTap(fixture.db, pending.id, 'und', 'Spanish', {
    lemma: 'test',
    translation: 'probando',
  });
  mockReader.revision++;
  await rerender(<VocabularyScreen />);
  expect(await screen.findByText('probando')).toBeTruthy();
  await removeOccurrence(fixture.db, pending.id);
  mockReader.revision++;
  await rerender(<VocabularyScreen />);
  expect(await screen.findByText(t.wordUnavailable)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(t.backToWords));
  expect(screen.getByText(t.wordsTitle)).toBeTruthy();
});

test('a failed load is retryable and a failed status write leaves the previous choice selected', async () => {
  await examples();
  jest.spyOn(fixture.db, 'getAllAsync').mockRejectedValueOnce(new Error('private data'));
  await render(<VocabularyScreen />);
  await fireEvent.press(await screen.findByText(t.retry));
  await fireEvent.press(await screen.findByText('run'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  try {
    jest.spyOn(fixture.db, 'runAsync').mockRejectedValueOnce(new Error('private data'));
    await press(t.known);
    await waitFor(() => expect(alert).toHaveBeenCalledWith(t.tapError));
    expect(screen.getByRole('radio', { name: t.new, checked: true })).toBeTruthy();
  } finally {
    alert.mockRestore();
  }
});

test('an imported word without a saved sentence stays searchable and editable', async () => {
  await fixture.db.runAsync("INSERT INTO words(id,lemma,language) VALUES('w','orphan','en')");
  await render(<VocabularyScreen />);
  await screen.findByText('orphan');
  await search('ORPHAN');
  await press('orphan');
  expect(screen.getByText(t.noWordPassages)).toBeTruthy();
  await press(t.known);
  expect((await readVocabulary(fixture.db))[0]?.status).toBe('known');
  expect(screen.queryByLabelText(t.openPassage)).toBeNull();
});
