import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { openDatabaseAsync } from 'expo-sqlite';
import { migrate } from '@/core/db/migrations';
import { removeImages } from '@/core/extractor/images';
import { browse } from '@/features/reader/Options';
import LibraryScreen from '@/features/library/LibraryScreen';
import { AppProvider } from '@/ui/AppState';
import { t } from '@/i18n';
import { openTestDb } from './database';

const mockWorkspace = { open: jest.fn(), add: jest.fn(), replace: jest.fn() };
jest.mock('@/features/Workspace', () => ({ useWorkspace: () => mockWorkspace }));
jest.mock('@/features/reader/Options', () => ({ browse: jest.fn() }));
jest.mock('@/core/extractor/images', () => ({
  localUri: (name: string) => 'file:///' + name,
  removeImages: jest.fn(),
}));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const url = 'https://stories.example.org/news';
const options = (title: string) => t.articleOptions.replace('{title}', title);
const press = (label: string) => fireEvent.press(screen.getByRole('button', { name: label }));
const menu = () => press(options('Sky maps'));

let fixture: ReturnType<typeof openTestDb>;
beforeEach(async () => {
  jest.clearAllMocks();
  fixture = openTestDb();
  await migrate(fixture.db);
  fixture.sql.exec(`
    INSERT INTO articles(id,title,canonical_url,html,plain_text,saved_at,minutes,folder,progress,reading_offset,last_read_at)
    VALUES
      ('a','Sky maps','${url}','','Look up at night.',1,4,'inbox',0,0,NULL),
      ('b','My notes',NULL,'','Clouds.',2,1,'inbox',0,0,NULL),
      ('c','The ocean',NULL,'','Tides.',3,8,'later',0.25,482,20);
    INSERT INTO images(article_id,position,source_url,filename) VALUES('a',0,'https://example.org/a','cover.png');
  `);
  jest.mocked(openDatabaseAsync).mockResolvedValue(fixture.db);
  await render(
    <AppProvider>
      <LibraryScreen />
    </AppProvider>,
  );
  await screen.findByText('Sky maps');
});
afterEach(() => jest.restoreAllMocks());

test('resume opens the saved position and menu actions route the original URL to the browser or importer', async () => {
  await fireEvent.press(await screen.findByText(t.continueReading));
  expect(mockWorkspace.open).toHaveBeenCalledWith('c');
  expect(screen.getByText('6 min left · 25%')).toBeTruthy();
  await menu();
  expect(screen.getByRole('button', { name: options('Sky maps'), expanded: true })).toBeTruthy();
  expect(screen.queryByText(t.moveToInbox)).toBeNull();
  await press(t.original);
  expect(browse).toHaveBeenCalledWith(url);
  await menu();
  await press(t.again);
  expect(mockWorkspace.replace).toHaveBeenCalledWith('a', url);
  await press(options('My notes'));
  expect(screen.queryByText(t.original)).toBeNull();
  expect(screen.queryByText(t.again)).toBeNull();
  await fireEvent.press(screen.getByText('My notes'));
  expect(mockWorkspace.open).toHaveBeenCalledWith('b');
});

test('moving an article refreshes folder contents and offers each other destination', async () => {
  for (const [action, folder] of [
    [t.moveToLater, t.later],
    [t.moveToArchive, t.archive],
    [t.moveToInbox, t.inbox],
  ] as const) {
    await menu();
    await press(action);
    await waitFor(() => expect(screen.queryByText('Sky maps')).toBeNull());
    await fireEvent.press(screen.getByText(folder));
    expect(await screen.findByText('Sky maps')).toBeTruthy();
  }
});

test('search filters by body in one folder, carries over to another and clears without navigation', async () => {
  const input = screen.getByLabelText(t.searchArticles);
  await fireEvent.changeText(input, 'night');
  await waitFor(() => expect(screen.queryByText('My notes')).toBeNull());
  expect(screen.getByText('Sky maps')).toBeTruthy();
  expect(screen.queryByText(t.continueReading)).toBeNull();
  await fireEvent.press(screen.getByText(t.later));
  expect(await screen.findByText(t.noArticleMatches)).toBeTruthy();
  await press(t.clearArticleSearch);
  expect(await screen.findByLabelText(options('The ocean'))).toBeTruthy();
});

test('delete requires confirmation and only cleans up images after a successful database write', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await menu();
  await press(t.delete);
  expect(alert).toHaveBeenCalledWith(
    t.delete,
    expect.stringContaining(t.deleteHelp),
    expect.any(Array),
  );
  expect(removeImages).not.toHaveBeenCalled();
  expect(screen.getByText('Sky maps')).toBeTruthy();
  const confirm = () =>
    alert.mock.lastCall?.[2]?.find((button) => button.style === 'destructive')?.onPress?.();
  jest.spyOn(fixture.db, 'runAsync').mockRejectedValueOnce(new Error('private storage error'));
  await act(async () => {
    await confirm();
  });
  expect(alert).toHaveBeenLastCalledWith(t.articleChangeFailed, t.saveHelp);
  expect(removeImages).not.toHaveBeenCalled();
  expect(screen.getByText('Sky maps')).toBeTruthy();
  await menu();
  await press(t.delete);
  await act(async () => {
    await confirm();
  });
  expect(removeImages).toHaveBeenCalledWith([
    { position: 0, source_url: 'https://example.org/a', filename: 'cover.png' },
  ]);
  await waitFor(() => expect(screen.queryByText('Sky maps')).toBeNull());
});
