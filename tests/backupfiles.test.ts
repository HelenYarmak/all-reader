import { Directory, File } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';
import {
  BackupTooLarge,
  clearExportCache,
  pickBackup,
  saveExport,
  shareExport,
} from '@/core/backup/files';

const mockWrite = jest.fn();
const mockDelete = jest.fn();
const mockClearDirectory = jest.fn();
const mockCreateFile = jest.fn((name: string) => ({
  uri: 'file:///cache/all-reader-exports/' + name,
  write: mockWrite,
}));
jest.mock('expo-file-system', () => ({
  File: class {
    static pickFileAsync = jest.fn();
    modificationTime: number;
    constructor(time: number) {
      this.modificationTime = time;
    }
    delete() {
      mockDelete(this.modificationTime);
    }
  },
  Directory: class {
    static pickDirectoryAsync = jest.fn();
    exists = true;
    createFile = mockCreateFile;
    create = jest.fn();
    delete = mockClearDirectory;
    list() {
      const File = jest.requireMock('expo-file-system').File;
      return [new File(1), new File(Date.now())];
    }
  },
  Paths: { cache: 'file:///cache' },
}));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
});

test('picking a backup respects cancellation, rejects oversized data before reading and leaves the source alone', async () => {
  const read = jest.fn(async () => '{"version":1}');
  const pick = File.pickFileAsync as jest.Mock;
  pick
    .mockResolvedValueOnce({ canceled: true, result: null })
    .mockResolvedValueOnce({ canceled: false, result: { size: 640 * 1024 * 1024, text: read } })
    .mockResolvedValueOnce({ canceled: false, result: { size: 13, text: read } });
  expect(await pickBackup()).toBeNull();
  await expect(pickBackup()).rejects.toBeInstanceOf(BackupTooLarge);
  expect(read).not.toHaveBeenCalled();
  expect(await pickBackup()).toBe('{"version":1}');
  expect(read).toHaveBeenCalledTimes(1);
});

test('saving writes to the selected folder and distinguishes cancellation from storage failure', async () => {
  const pick = Directory.pickDirectoryAsync as jest.Mock;
  pick
    .mockRejectedValueOnce(new Error('Picker was cancelled'))
    .mockRejectedValueOnce(new Error('No access'))
    .mockResolvedValueOnce({ createFile: mockCreateFile });
  expect(await saveExport('csv', 'rows')).toBeNull();
  await expect(saveExport('csv', 'rows')).rejects.toThrow('No access');
  expect(mockWrite).not.toHaveBeenCalled();
  const name = await saveExport('csv', 'rows');
  expect(name).toMatch(/^all-reader-vocabulary-[\dT.Z-]+\.csv$/);
  expect(mockCreateFile).toHaveBeenCalledWith(name, 'text/csv');
  expect(mockWrite).toHaveBeenCalledWith('rows');
  expect(shareAsync).not.toHaveBeenCalled();
});

test('sharing uses a private, correctly named file and retains recent exports for the recipient', async () => {
  jest.mocked(isAvailableAsync).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect(await shareExport('json', '{}', 'Backup')).toBe(false);
  expect(mockWrite).not.toHaveBeenCalled();
  expect(await shareExport('json', '{}', 'Backup')).toBe(true);
  expect(mockDelete.mock.calls).toEqual([[1]]);
  expect(mockCreateFile).toHaveBeenCalledWith(
    expect.stringMatching(/backup-.*\.json$/),
    'application/json',
  );
  expect(mockWrite).toHaveBeenCalledWith('{}');
  expect(shareAsync).toHaveBeenCalledWith(
    expect.stringMatching(/^file:\/\/\/cache\/all-reader-exports\/.*\.json$/),
    Platform.OS === 'android' ? { mimeType: 'application/json', dialogTitle: 'Backup' } : {},
  );
  expect(mockClearDirectory).not.toHaveBeenCalled();
  clearExportCache();
  expect(mockClearDirectory).toHaveBeenCalledTimes(1);
});
