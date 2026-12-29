import { openTestDb } from './database';
import { migrate } from '@/core/db/migrations';
import {
  listArticles,
  readArticle,
  savePosition,
  saveArticle,
  listWords,
  setTypography,
  findByLink,
  removeOccurrence,
  updateOccurrence,
  defaultTypography,
} from '@/core/db/articles';
import { readSummary } from '@/core/db/queries';
import { pastedArticle, extractedMessage, snapshotMessage } from '@/core/extractor/content';
import { readerMessage } from '@/core/reader';
import { translateTap } from '@/core/ai/translate';
import { createProvider, TranslationError, type TranslationProvider } from '@/core/ai/providers';
import { activeSettings, saveSettings } from '@/core/ai/settings';
import { articleUrl, sharedArticle } from '@/core/extractor/links';
import { redirectSystemPath } from '../app/+native-intent';
import { relocate } from '@/core/anchors';
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  deleteItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));
jest.mock('@/core/ai/providers', () => ({
  ...jest.requireActual<typeof import('@/core/ai/providers')>('@/core/ai/providers'),
  createProvider: jest.fn(),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, text: string) =>
    process.getBuiltinModule('node:crypto').createHash(algorithm).update(text).digest('hex'),
  randomUUID: () => process.getBuiltinModule('node:crypto').randomUUID(),
}));

test.each([
  'http://localhost:5000',
  'http://foo.localhost./news',
  'https://server',
  'file:///system',
  'javascript:alert(1)',
  'https://u:pass@example.org',
  'http://127.1/',
  'http://0177.0.0.1',
  'http://2130706433',
  'http://0x7f000001',
  'http://10.1.1.1',
  'http://192.168.1.1',
  'http://172.31.2.3',
  'https://169.254.169.254/',
  'http://100.64.1.0',
  'http://192.168.1.1.nip.io',
  'http://[::1]/',
  'http://[::ffff:7f00:1]/',
  'http://[fc00::1]/',
  'https://bad\\example.org',
])('rejects unsafe article addresses %s', (raw) => expect(articleUrl(raw)).toBeNull());

const url = 'https://stories.example.org/news?article=2';
test('URL and caption shares are normalized, plain text is editable and files are ignored', () => {
  for (const shareType of ['url', 'text']) {
    const share = sharedArticle([
      { shareType, value: 'Headline\n' + url + '&utm_medium=share&gclid=2#link' },
    ])!;
    expect(share).toMatchObject({ mode: 'link', auto: true });
    expect(articleUrl(share.value)).toBe(url);
  }
  expect(sharedArticle([{ shareType: 'text', value: 'Just words' }])).toEqual({
    mode: 'text',
    auto: false,
    value: 'Just words',
  });
  expect(sharedArticle([{ shareType: 'file', value: 'file://doc' }])).toBeNull();
  expect(redirectSystemPath({ initial: false, path: 'allreader://expo-sharing' })).toBe('/');
  expect(redirectSystemPath({ initial: true, path: '/settings' })).toBe('/settings');
});
test('pasted text is never interpreted as markup', () => {
  const text = '<img src=x onerror=attack()>&\nNext';
  const body = pastedArticle(text, 'My title')!;
  expect(body.html).not.toContain('<img');
  expect(body.plainText).toBe(text);
  expect(body.title).toBe('My title');
  expect(pastedArticle('  ', '')).toBeNull();
  expect(pastedArticle('A'.repeat(600001), '')).toBeNull();
});
test('only valid payloads are accepted by each isolated bridge', () => {
  const body = pastedArticle('A brief sentence', '')!;
  expect(snapshotMessage(JSON.stringify({ kind: 'article', ...body }))).toBeNull();
  expect(snapshotMessage(JSON.stringify({ kind: 'snapshot', html: 'hi', url: 3 }))).toBeNull();
  expect(extractedMessage('{bad')).toBeNull();
  expect(extractedMessage(JSON.stringify({ kind: 'article', ...body, images: [{}] }))).toBeNull();
  expect(
    extractedMessage(JSON.stringify({ kind: 'article', ...body, images: Array(25).fill('x') })),
  ).toBeNull();
  expect(extractedMessage(JSON.stringify({ kind: 'article', ...body }))).toEqual(body);
});
test('ambiguous and missing passages are not automatically placed', () => {
  const anchor = { surface: 'home', start_offset: null, before_text: 'near ', after_text: ' now' };
  expect(relocate('near home now near home now', anchor)).toBeNull();
  expect(relocate('never home again', anchor)).toBeNull();
  expect(relocate('They are near home now', anchor)).toBe(14);
});

describe('reading and vocabulary in SQLite', () => {
  let fixture: ReturnType<typeof openTestDb>;
  const body = pastedArticle('A red leaf. Another red leaf landed on the grass.', 'Fall')!;
  const tap = {
    surface: 'red',
    sentence: 'Another red leaf landed on the grass.',
    start: body.plainText.lastIndexOf('red'),
  };
  const provider: TranslationProvider = {
    id: 'compatible',
    validate: jest.fn(),
    translate: jest.fn(),
  };
  const profile = {
    provider: 'compatible' as const,
    model: 'fake',
    endpoint: 'http://192.168.1.10:11434/v1',
    target: 'Spanish',
  };
  beforeEach(async () => {
    fixture = openTestDb();
    const { db } = fixture;
    await migrate(db);
    await saveSettings(db, profile, '');
    jest.mocked(createProvider).mockReturnValue(provider);
    jest
      .mocked(provider.translate)
      .mockReset()
      .mockResolvedValue({ translation: 'rojo', lemma: 'red', note: 'Un color.' });
    await saveArticle(db, 'a', url, body, []);
  });
  afterEach(() => fixture.sql.close());
  test('article, preference, image and progress records survive re-reading', async () => {
    const { db } = fixture;
    expect(await findByLink(db, url)).toEqual({ id: 'a' });
    await expect(saveArticle(db, 'duplicate', url, body, [])).rejects.toThrow();
    await savePosition(db, 'a', 310, 0.48);
    await setTypography(db, { ...defaultTypography, font_size: 25 });
    expect((await listArticles(db, 'inbox'))[0]).toMatchObject({
      title: 'Fall',
      reading_offset: 310,
      progress: 0.48,
    });
    const saved = await readArticle(db, 'a');
    expect(saved.typography.font_size).toBe(25);
    expect(saved.article.plain_text).toBe(body.plainText);
    const image = { position: 1, source_url: 'https://example.org/a.png', filename: null };
    await expect(saveArticle(db, 'rollback', null, body, [image, image])).rejects.toThrow();
    expect(await listArticles(db, 'inbox')).toHaveLength(1);
  });
  test('invalid offsets, bridge types, forged words and navigation URLs cannot trigger a lookup or navigation', async () => {
    const { article } = await readArticle(fixture.db, 'a');
    const message = (obj: unknown) => readerMessage(JSON.stringify(obj), article);
    expect(message({ ...tap, kind: 'tap', link: 'file:///test' })).toMatchObject({ link: null });
    expect(message({ ...tap, kind: 'tap', link: null, start: 0 })).toBeNull();
    expect(message({ ...tap, kind: 'tap', link: null, surface: 'fake' })).toBeNull();
    expect(message({ kind: 'position', offset: 10, progress: 2 })).toBeNull();
    expect(message({ kind: 'position', offset: 10, progress: 0.2 })).toBeTruthy();
  });
  test('one provider call for simultaneous and repeated taps, one word for two occurrences', async () => {
    const { db } = fixture;
    const { article } = await readArticle(db, 'a');
    const lookup = () => translateTap(db, article, tap);
    await Promise.all([lookup(), lookup()]);
    expect((await lookup()).translation).toBe('rojo');
    expect(provider.translate).toHaveBeenCalledTimes(1);
    expect((await readArticle(db, 'a')).marks.map((m) => m.start_offset)).toEqual([tap.start]);
    await translateTap(db, article, { surface: 'red', sentence: 'A red leaf.', start: 2 }, false);
    expect(await listWords(db)).toHaveLength(1);
    expect((await readArticle(db, 'a')).marks).toHaveLength(2);
    expect((await readSummary(db)).vocabulary).toBe(1);
  });
  test('failures leave a saved occurrence until explicit retry', async () => {
    const { db } = fixture;
    const { article } = await readArticle(db, 'a');
    jest.mocked(provider.translate).mockRejectedValueOnce(new TranslationError('offline'));
    expect((await translateTap(db, article, tap)).error_code).toBe('offline');
    expect((await translateTap(db, article, tap)).translation).toBeNull();
    expect(provider.translate).toHaveBeenCalledTimes(1);
    expect((await listWords(db))[0]?.surface).toBe('red');
    await translateTap(db, article, tap, true);
    expect((await listWords(db))[0]?.translation).toBe('rojo');
  });
  test('same sentence in different articles shares a request, while edits stay with the passage', async () => {
    const { db } = fixture;
    const lookup = async (id: string) => {
      if (id !== 'a') await saveArticle(db, id, null, body, []);
      return translateTap(db, (await readArticle(db, id)).article, tap);
    };
    await saveArticle(db, 'b', null, body, []);
    const first = (await readArticle(db, 'a')).article,
      second = (await readArticle(db, 'b')).article;
    const [one, two] = await Promise.all([
      translateTap(db, first, tap),
      translateTap(db, second, tap),
    ]);
    expect(provider.translate).toHaveBeenCalledTimes(1);
    expect(one.id).not.toBe(two.id);
    expect(one.word_id).toBe(two.word_id);
    await updateOccurrence(db, one.id, {
      translation: 'roja',
      user_note: 'A leaf',
      status: 'learning',
    });
    expect(await lookup('a')).toMatchObject({
      translation: 'roja',
      user_note: 'A leaf',
      status: 'learning',
    });
    expect(await lookup('c')).toMatchObject({
      translation: 'rojo',
      user_note: null,
      status: 'learning',
    });
    expect(provider.translate).toHaveBeenCalledTimes(1);
    await removeOccurrence(db, one.id);
    expect((await readArticle(db, 'a')).marks).toHaveLength(0);
    expect((await listWords(db))[0]).toMatchObject({ translation: 'rojo', status: 'learning' });
    for (const [index, patch] of [
      { target: 'French' },
      { model: 'other' },
      { endpoint: 'https://ai.example.org/v1' },
    ].entries()) {
      await saveSettings(db, { ...profile, ...patch }, '');
      await lookup('alternative' + index);
    }
    expect(provider.translate).toHaveBeenCalledTimes(4);
    expect(await db.getAllAsync('SELECT fingerprint FROM translation_cache')).toHaveLength(4);
  });
  test('switching languages keeps a single mark, preserves corrections, and works offline on return', async () => {
    const { db } = fixture;
    const { article } = await readArticle(db, 'a');
    const first = await translateTap(db, article, tap);
    await updateOccurrence(db, first.id, {
      translation: 'roja',
      user_note: 'Leaf color',
      status: 'learning',
    });
    jest
      .mocked(provider.translate)
      .mockResolvedValueOnce({ translation: 'червоний', lemma: 'Red', note: 'Колір листя.' });
    const second = await translateTap(db, article, tap, true, 'Ukrainian');
    expect(second).toMatchObject({
      id: first.id,
      word_id: first.word_id,
      target_language: 'Ukrainian',
      translation: 'червоний',
      user_note: 'Leaf color',
      status: 'learning',
    });
    expect((await activeSettings(db))?.target).toBe('Ukrainian');
    expect((await readArticle(db, 'a')).marks).toHaveLength(1);
    expect(await listWords(db)).toHaveLength(1);
    const newWord = await translateTap(db, article, {
      surface: 'red',
      sentence: 'A red leaf.',
      start: 2,
    });
    expect(newWord.target_language).toBe('Ukrainian');
    expect(jest.mocked(provider.translate).mock.calls.at(-1)?.[0].targetLang).toBe('Ukrainian');
    await db.runAsync('DELETE FROM translation_cache');
    await db.runAsync('DELETE FROM translation_settings');
    expect(await translateTap(db, article, tap, true, 'Spanish')).toMatchObject({
      translation: 'roja',
      target_language: 'Spanish',
      note: 'Un color.',
      user_note: 'Leaf color',
    });
    expect(await translateTap(db, article, tap, true, 'Ukrainian')).toMatchObject({
      translation: 'червоний',
      note: 'Колір листя.',
    });
    expect(provider.translate).toHaveBeenCalledTimes(3);
    await removeOccurrence(db, first.id);
    expect(await db.getAllAsync('SELECT * FROM occurrence_translations')).toEqual([]);
  });
  test('a failed language switch leaves the saved answer intact and can be retried', async () => {
    const { db } = fixture;
    const { article } = await readArticle(db, 'a');
    const first = await translateTap(db, article, tap);
    jest.mocked(provider.translate).mockRejectedValueOnce(new TranslationError('offline'));
    const failure = await translateTap(db, article, tap, true, 'French');
    expect(failure).toMatchObject({
      translation: 'rojo',
      error_code: 'offline',
      target_language: 'Spanish',
    });
    expect(await translateTap(db, article, tap)).toEqual(first);
    expect(provider.translate).toHaveBeenCalledTimes(2);
    jest.mocked(provider.translate).mockResolvedValueOnce({ translation: 'rouge', lemma: 'red' });
    const next = await translateTap(db, article, tap, true, 'French');
    expect(next).toMatchObject({
      translation: 'rouge',
      target_language: 'French',
      error_code: null,
    });
    expect(provider.translate).toHaveBeenCalledTimes(3);
  });
  test('a phrase starting at the same offset as a word can be saved and removed independently', async () => {
    const { db } = fixture;
    const { article } = await readArticle(db, 'a');
    const word = await translateTap(db, article, tap);
    jest
      .mocked(provider.translate)
      .mockResolvedValueOnce({ translation: 'hoja roja', lemma: 'red leaf' });
    const phrase = await translateTap(db, article, { ...tap, surface: 'red leaf' });
    expect(phrase.word_id).not.toBe(word.word_id);
    expect((await readArticle(db, 'a')).marks).toHaveLength(2);
    await saveArticle(db, 'a', url, pastedArticle('Intro. ' + body.plainText, '')!, [], true);
    expect((await readArticle(db, 'a')).marks.map((m) => m.start_offset)).toEqual([
      tap.start + 7,
      tap.start + 7,
    ]);
    await removeOccurrence(db, phrase.id);
    expect((await readArticle(db, 'a')).marks).toMatchObject([{ surface: 'red' }]);
    expect(await listWords(db)).toHaveLength(1);
    expect(await db.getAllAsync('SELECT id FROM words')).toHaveLength(1);
  });
  test('a missing key preserves the word and note for manual translation or retry', async () => {
    const { db } = fixture;
    const { article } = await readArticle(db, 'a');
    await db.runAsync('DELETE FROM translation_settings');
    const saved = await translateTap(db, article, tap);
    expect(saved).toMatchObject({ error_code: 'key', word_id: null, translation: null });
    await updateOccurrence(db, saved.id, { user_note: 'Ask teacher' });
    expect(await listWords(db)).toMatchObject([{ user_note: 'Ask teacher', error_code: 'key' }]);
    await updateOccurrence(db, saved.id, { translation: 'rojo', status: 'known' });
    expect(await translateTap(db, article, tap)).toMatchObject({
      error_code: null,
      user_note: 'Ask teacher',
      translation: 'rojo',
      status: 'known',
    });
    expect(provider.translate).not.toHaveBeenCalled();
  });
  test('single-sentence clips give context without sending the entire article', async () => {
    const { db } = fixture;
    const sentence = 'Red leaves fall from the trees.';
    await saveArticle(db, 'short', null, pastedArticle(sentence, 'Autumn')!, []);
    const { article } = await readArticle(db, 'short');
    for (const surface of ['Red', 'trees']) {
      await translateTap(db, article, { surface, sentence, start: sentence.indexOf(surface) });
      const input = jest.mocked(provider.translate).mock.calls.at(-1)![0];
      expect(input.sentence).toContain(surface);
      expect(input.sentence.length).toBeGreaterThan(surface.length);
      expect(JSON.stringify(input)).not.toContain(sentence);
      expect(JSON.stringify(input)).not.toContain('Autumn');
    }
  });
  test('re-download relocates or detaches an underline, deletion keeps the saved sentence', async () => {
    const { db } = fixture;
    await translateTap(db, (await readArticle(db, 'a')).article, tap);
    await saveArticle(db, 'a', url, pastedArticle('Intro. ' + body.plainText, '')!, [], true);
    expect((await readArticle(db, 'a')).marks[0]?.start_offset).toBe(tap.start + 7);
    await saveArticle(
      db,
      'a',
      url,
      pastedArticle('New article with no matching text.', '')!,
      [],
      true,
    );
    expect((await readArticle(db, 'a')).marks).toEqual([]);
    await db.runAsync('DELETE FROM articles WHERE id=?', 'a');
    expect((await listWords(db))[0]).toMatchObject({
      article_id: null,
      sentence: tap.sentence,
      start_offset: null,
    });
  });
});
