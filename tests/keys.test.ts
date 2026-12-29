import * as SecureStore from 'expo-secure-store';
import { openTestDb } from './database';
import { migrate } from '@/core/db/migrations';
import { defaults } from '@/core/ai/providers';
import {
  activeSettings,
  baseAddress,
  credentials,
  forgetKey,
  insecureAddress,
  keyHint,
  saveSettings,
  type Settings,
} from '@/core/ai/settings';
import { translateTap } from '@/core/ai/translate';
import { saveArticle, readArticle } from '@/core/db/articles';
import { readerDocument } from '@/core/reader';
import { pastedArticle } from '@/core/extractor/content';
import { palettes } from '@/ui/theme';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => process.getBuiltinModule('node:crypto').randomUUID(),
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, text: string) =>
    process.getBuiltinModule('node:crypto').createHash(algorithm).update(text).digest('hex'),
}));
jest.mock('expo-clipboard', () => ({}));
const secret = 'synthetic-key-for-storage-only';
const custom: Settings = {
  provider: 'compatible',
  model: 'custom',
  target: 'French',
  endpoint: 'http://192.168.1.23:11434/v1',
};
const hosted: Settings = { provider: 'openai', ...defaults.openai, target: 'French' };
let fixture: ReturnType<typeof openTestDb>;
beforeEach(async () => {
  const items = new Map<string, string>();
  jest
    .mocked(SecureStore.getItemAsync)
    .mockReset()
    .mockImplementation(async (slot) => items.get(slot) ?? null);
  jest
    .mocked(SecureStore.setItemAsync)
    .mockReset()
    .mockImplementation(async (slot, value) => {
      items.set(slot, value);
    });
  jest
    .mocked(SecureStore.deleteItemAsync)
    .mockReset()
    .mockImplementation(async (slot) => {
      items.delete(slot);
    });
  fixture = openTestDb();
  await migrate(fixture.db);
});
afterEach(() => fixture.sql.close());

test('keys remain in device storage and are never forwarded to another provider or base URL', async () => {
  const { db } = fixture;
  const writes = jest.spyOn(db, 'runAsync');
  await saveSettings(db, hosted, secret);
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
    expect.any(String),
    expect.stringContaining(secret),
    { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
  );
  expect(await keyHint(hosted)).toBe('•••• only');
  expect(await activeSettings(db)).toEqual(hosted);
  expect(await credentials(custom)).toMatchObject({ key: '' });
  await saveSettings(db, custom, 'different-example-key');
  expect(await credentials(custom)).toMatchObject({ key: 'different-example-key' });
  expect(await credentials({ ...custom, endpoint: custom.endpoint + '/v2' })).toMatchObject({
    key: '',
  });
  expect(await credentials({ ...custom, endpoint: 'https://another.example/v1' })).toMatchObject({
    key: '',
  });
  expect(await credentials(hosted)).toMatchObject({ key: secret });
  await forgetKey('compatible');
  expect(await keyHint(custom)).toBe('');
  expect(await keyHint(hosted)).toBe('•••• only');
  await saveArticle(db, 'a', null, pastedArticle('A small test.', 'Test')!, []);
  expect(readerDocument(await readArticle(db, 'a'), palettes.dark)).not.toContain(secret);
  expect(JSON.stringify(writes.mock.calls)).not.toContain(secret);
  expect(JSON.stringify(writes.mock.calls)).not.toContain('different-example-key');
});

test('failed settings writes restore the previous key and reject with a safe message', async () => {
  const { db } = fixture;
  await saveSettings(db, hosted, secret);
  jest.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error(secret));
  await expect(
    saveSettings(db, { ...hosted, target: 'Polish' }, 'changed-key'),
  ).rejects.toMatchObject({ code: 'storage', message: 'storage' });
  expect(await credentials(hosted)).toMatchObject({ key: secret });
  expect(await activeSettings(db)).toEqual(hosted);
  jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error(secret));
  await expect(saveSettings(db, hosted, secret)).rejects.toMatchObject({
    code: 'storage',
    message: 'storage',
  });
  expect(await credentials(hosted)).toMatchObject({ key: secret });
});

test('an identical new occurrence uses the persistent cache before trying to access the key', async () => {
  const { db } = fixture;
  await saveSettings(db, hosted, secret);
  await forgetKey('openai');
  const sentence = 'A red bird.';
  const tap = { surface: 'red', sentence, start: 2 };
  await saveArticle(db, 'a', null, pastedArticle(sentence + ' Second sentence.', 'Bird')!, []);
  const { article } = await readArticle(db, 'a');
  const input = [
    tap.surface,
    sentence,
    article.language,
    hosted.target,
    hosted.provider,
    hosted.endpoint,
    hosted.model,
  ];
  const fingerprint = process
    .getBuiltinModule('node:crypto')
    .createHash('sha256')
    .update(JSON.stringify(input))
    .digest('hex');
  await db.runAsync(
    'INSERT INTO translation_cache(fingerprint,translation,lemma) VALUES (?,?,?)',
    fingerprint,
    'rouge',
    'red',
  );
  jest.mocked(SecureStore.getItemAsync).mockClear();
  expect(await translateTap(db, article, tap)).toMatchObject({
    translation: 'rouge',
    lemma: 'red',
  });
  expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
});

test('HTTP warning distinguishes local servers and lookalike domains', () => {
  expect(insecureAddress('http://192.168.1.2:11434')).toBe('local');
  expect(insecureAddress('http://10.2.3.4')).toBe('local');
  expect(insecureAddress('http://172.31.0.4')).toBe('local');
  expect(insecureAddress('http://172.32.0.4')).toBe('public');
  expect(insecureAddress('http://10.2.3.4.example.org')).toBe('public');
  expect(insecureAddress('https://api.example.org')).toBeNull();
  expect(baseAddress('http://192.168.1.23:11434/')).toBe(custom.endpoint);
  expect(baseAddress(custom.endpoint + '/chat/completions/')).toBe(custom.endpoint);
  for (const endpoint of [
    'https://x:pass@example.org',
    'https://example.org/v1?key=value',
    'file:///tmp',
    'https://host/#token',
  ])
    expect(() => baseAddress(endpoint)).toThrow('config');
});
