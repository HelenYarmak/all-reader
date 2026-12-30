import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { deleteItemAsync } from 'expo-secure-store';
import { activeSettings, preferredTarget } from '@/core/ai/settings';
import { exportBackup } from '@/core/backup/data';
import { pickBackup, saveExport, shareExport, clearExportCache } from '@/core/backup/files';
import { clearMedia } from '@/core/extractor/images';
import { migrate } from '@/core/db/migrations';
import { readSummary } from '@/core/db/queries';
import { DataSettings } from '@/features/settings/DataSettings';
import { t } from '@/i18n';
import { palettes } from '@/ui/theme';
import { openTestDb } from './database';

jest.mock('expo-secure-store', () => ({ deleteItemAsync: jest.fn() }));
jest.mock('expo-clipboard', () => ({}));
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('@/core/backup/files', () => ({
  ...jest.requireActual('@/core/backup/files'),
  pickBackup: jest.fn(),
  saveExport: jest.fn(),
  shareExport: jest.fn(),
  clearExportCache: jest.fn(),
}));
jest.mock('@/core/extractor/images', () => ({ clearMedia: jest.fn() }));
jest.mock('@/ui/AppState', () => ({ useReader: () => mockReader }));

let local: ReturnType<typeof openTestDb>;
let mockReader: {
  db: ReturnType<typeof openTestDb>['db'];
  colors: typeof palettes.dark;
  refresh: jest.Mock;
};
let alert: jest.SpiedFunction<typeof Alert.alert>;
beforeEach(async () => {
  jest.clearAllMocks();
  local = openTestDb();
  await migrate(local.db);
  mockReader = { db: local.db, colors: palettes.dark, refresh: jest.fn() };
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<DataSettings />);
});
afterEach(() => {
  local.sql.close();
  jest.restoreAllMocks();
});

async function choose(text: string) {
  const button = alert.mock.calls.at(-1)?.[2]?.find((b) => b.text === text);
  expect(button).toBeDefined();
  await act(async () => {
    button?.onPress?.();
  });
}
function seed() {
  local.sql.exec(`
    UPDATE preferences SET theme='light';
    INSERT INTO translation_profiles VALUES ('compatible','model','http://example.org/v1');
    INSERT INTO translation_settings VALUES (1,'compatible','Ukrainian');
    INSERT INTO articles(id,title,html,plain_text,saved_at) VALUES ('a','Example','<p>Some text.</p>','Some text.',1);
    INSERT INTO words(id,lemma,language,status) VALUES ('w','text','en','learning');
    INSERT INTO occurrences(id,article_id,word_id,surface,sentence,start_offset,created_at) VALUES ('o','a','w','text','Some text.',5,2);
    INSERT INTO translation_cache VALUES ('test','Cached answer','text',NULL);
    INSERT INTO images VALUES ('a',0,'https://example.org/a','image.jpg');
  `);
}

test('preview, cancel, merge with a custom server disabled and then explicitly enable it', async () => {
  seed();
  jest.mocked(pickBackup).mockResolvedValue(await exportBackup(local.db));
  local.sql.exec(
    "DELETE FROM translation_settings; DELETE FROM translation_profiles; UPDATE preferences SET theme='dark'; DELETE FROM occurrences; DELETE FROM articles; DELETE FROM words;",
  );
  const press = () => fireEvent.press(screen.getByText(t.importJson));
  await press();
  const preview = alert.mock.calls.at(-1);
  expect(preview?.[0]).toBe(t.backupPreview);
  expect(preview?.[1]).toContain(t.aiPublic);
  expect(preview?.[1]).toContain('http://example.org/v1');
  expect(preview?.[1]).toContain('Articles · 1');
  expect((await readSummary(local.db)).inbox).toBe(0);
  await choose(t.cancel);
  expect(mockReader.refresh).not.toHaveBeenCalled();
  await press();
  await choose(t.importDisabled);
  await waitFor(() => expect(alert).toHaveBeenCalledWith(t.imported));
  expect(await activeSettings(local.db)).toBeNull();
  expect(await preferredTarget(local.db)).toBe('Ukrainian');
  expect(mockReader.refresh).toHaveBeenCalledWith(true);
  await press();
  await choose(t.importEnabled);
  await waitFor(() => expect(mockReader.refresh).toHaveBeenCalledTimes(2));
  expect(await activeSettings(local.db)).toMatchObject({ provider: 'compatible' });
  expect(await readSummary(local.db)).toMatchObject({ inbox: 1, vocabulary: 1, theme: 'light' });
  expect(deleteItemAsync).not.toHaveBeenCalled();
});

test('picker cancellation and invalid contents never update the database or expose input', async () => {
  jest.mocked(pickBackup).mockResolvedValueOnce(null).mockResolvedValueOnce('private invalid data');
  await fireEvent.press(screen.getByText(t.importJson));
  expect(alert).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(t.importJson));
  expect(alert.mock.calls).toEqual([[t.importFailed, t.invalidBackup]]);
  expect(mockReader.refresh).not.toHaveBeenCalled();
});

test('exports are created only after the user picks a destination', async () => {
  seed();
  jest.mocked(saveExport).mockResolvedValueOnce('test.json');
  jest.mocked(shareExport).mockResolvedValueOnce(true);
  await fireEvent.press(screen.getByText(t.exportJson));
  expect(saveExport).not.toHaveBeenCalled();
  await choose(t.saveFolder);
  await waitFor(() => expect(alert).toHaveBeenCalledWith(t.fileSaved, 'test.json'));
  expect(saveExport).toHaveBeenCalledWith('json', await exportBackup(local.db));
  await fireEvent.press(screen.getByText(t.exportCsv));
  await choose(t.shareFile);
  await waitFor(() =>
    expect(shareExport).toHaveBeenCalledWith(
      'csv',
      expect.stringContaining('Some text.'),
      t.exportCsv,
    ),
  );
});

test('delete needs confirmation and clears all local stores including cached translations and keys', async () => {
  seed();
  await fireEvent.press(screen.getByText(t.eraseAll));
  expect((await readSummary(local.db)).inbox).toBe(1);
  expect(deleteItemAsync).not.toHaveBeenCalled();
  await choose(t.eraseAll);
  await waitFor(() => expect(alert).toHaveBeenCalledWith(t.eraseDone));
  expect(await readSummary(local.db)).toEqual({
    inbox: 0,
    later: 0,
    archive: 0,
    vocabulary: 0,
    theme: 'dark',
  });
  for (const name of [
    'translation_settings',
    'translation_profiles',
    'translation_cache',
    'images',
    'occurrences',
  ]) {
    expect(local.sql.prepare('SELECT * FROM ' + name).all()).toEqual([]);
  }
  expect(deleteItemAsync).toHaveBeenCalledTimes(3);
  expect(clearMedia).toHaveBeenCalledTimes(1);
  expect(clearExportCache).toHaveBeenCalledTimes(1);
  expect(mockReader.refresh).toHaveBeenCalledWith(true);
});

test('partial cleanup reports the failure and still tries every storage location', async () => {
  jest.mocked(deleteItemAsync).mockRejectedValueOnce(new Error('private storage detail'));
  await fireEvent.press(screen.getByText(t.eraseAll));
  await choose(t.eraseAll);
  await waitFor(() => expect(alert).toHaveBeenCalledWith(t.eraseFailed, t.eraseRetry));
  expect(deleteItemAsync).toHaveBeenCalledTimes(3);
  expect(clearExportCache).toHaveBeenCalledTimes(1);
  expect(alert).not.toHaveBeenCalledWith(t.eraseDone);
});
