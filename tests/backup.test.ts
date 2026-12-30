import * as SecureStore from 'expo-secure-store';
import { fetch } from 'expo/fetch';
import { activeSettings, preferredTarget } from '@/core/ai/settings';
import { exportBackup, exportVocabularyCsv, mergeBackup, parseBackup } from '@/core/backup/data';
import { migrate } from '@/core/db/migrations';
import { openTestDb } from './database';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => process.getBuiltinModule('node:crypto').randomUUID(),
}));
jest.mock('expo-clipboard', () => ({}));

const secret = 'synthetic-only-for-the-test';
let source: ReturnType<typeof openTestDb>;
let dest: ReturnType<typeof openTestDb>;

beforeEach(async () => {
  jest.clearAllMocks();
  source = openTestDb();
  dest = openTestDb();
  await migrate(source.db);
  await migrate(dest.db);
  source.sql.exec(`
    UPDATE preferences SET theme='light',font_family='sans-serif',line_spacing=1.9,font_size=25;
    INSERT INTO translation_profiles VALUES ('openai','model','https://api.openai.com/v1'),
      ('compatible','local-test','http://192.168.1.15:11434/v1');
    INSERT INTO translation_settings VALUES (1,'compatible','Ukrainian');
    INSERT INTO articles(id,canonical_url,title,html,plain_text,saved_at,folder,progress,reading_offset,last_read_at,minutes) VALUES
      ('a','https://example.org/article','A title','<p>Read the page.</p><img data-image="0">','Read the page.',10,'later',0.5,50,100,3),
      ('p',NULL,'Pasted','<p>Stay put.</p>','Stay put.',12,'archive',0,0,NULL,1);
    INSERT INTO words(id,lemma,language,status) VALUES ('w','page','en','learning'),('d','leaf','en','known');
    INSERT INTO occurrences(id,article_id,word_id,surface,sentence,start_offset,before_text,after_text,translation,target_language,note,user_note,created_at)
      VALUES ('o','a','w','page','Read the page.',9,'Read the ','.','сторінка','Ukrainian','Note.','My correction',10),
             ('d',NULL,'d','leaf','A leaf.',2,'A ','.','feuille','French',NULL,NULL,11),
             ('p','p',NULL,'Stay','Stay put.',0,'',' put.',NULL,'Ukrainian',NULL,NULL,12),
             ('phrase','p',NULL,'Stay put','Stay put.',0,'','.',NULL,'Ukrainian',NULL,NULL,13);
    UPDATE occurrences SET error_code='offline' WHERE id='phrase';
    INSERT INTO occurrence_translations VALUES ('o','Spanish','página','Manual.');
  `);
});
afterEach(() => {
  source.sql.close();
  dest.sql.close();
  jest.restoreAllMocks();
});
async function backup() {
  return parseBackup(await exportBackup(source.db));
}

test('round trip preserves folders, positions, overlapping marks, detached words, settings and all languages', async () => {
  const text = await exportBackup(source.db);
  const data = parseBackup('\uFEFF' + text);
  expect(data).toMatchObject({
    format: 'all-reader',
    version: 1,
    settings: { theme: 'light', target_language: 'Ukrainian', provider: 'compatible' },
  });
  await mergeBackup(dest.db, data, { activateCustom: true });
  await mergeBackup(dest.db, data, { activateCustom: true });
  expect(await exportBackup(dest.db)).toBe(text);
  expect(JSON.stringify(data)).toBe(text);
  expect(dest.sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  expect(await activeSettings(dest.db)).toMatchObject({
    provider: 'compatible',
    endpoint: 'http://192.168.1.15:11434/v1',
  });
});

test('export and restore never read secrets, image metadata, cache entries, unknown database fields or the network', async () => {
  const { sql, db } = source;
  const logs = [
    jest.spyOn(console, 'log'),
    jest.spyOn(console, 'error'),
    jest.spyOn(console, 'warn'),
  ];
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue(secret);
  sql.exec(`
    ALTER TABLE articles ADD COLUMN private_extra TEXT;
    ALTER TABLE translation_profiles ADD COLUMN api_key TEXT;
    ALTER TABLE occurrences ADD COLUMN private_extra TEXT;
    UPDATE articles SET private_extra='${secret}';
    UPDATE occurrences SET private_extra='${secret}';
    UPDATE translation_profiles SET api_key='${secret}';
    INSERT INTO translation_cache VALUES ('fingerprint','${secret}','test',NULL);
    INSERT INTO images VALUES ('a',0,'https://images.example.org/${secret}','${secret}.jpg');
  `);
  const json = await exportBackup(db);
  const csv = await exportVocabularyCsv(db);
  await mergeBackup(dest.db, parseBackup(json));
  expect(json + csv).not.toContain(secret);
  expect(json).not.toMatch(/api_key|translation_cache|filename|private_extra|data:image/);
  expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  expect(() => parseBackup('{"broken":"' + secret)).toThrow('Invalid All Reader backup');
  expect(JSON.stringify(logs.map((log) => log.mock.calls))).not.toContain(secret);
});

test('normalizes addresses, requires explicit permission for custom activation, and keeps language-only settings', async () => {
  const data = await backup();
  data.settings.profiles.find((p) => p.provider === 'compatible')!.endpoint =
    'http://192.168.1.15:11434/v1/chat/completions/';
  data.settings.profiles.find((p) => p.provider === 'openai')!.endpoint =
    'https://untrusted.example.org/v1';
  const parsed = parseBackup(JSON.stringify(data));
  expect(parsed.settings.profiles.map((p) => p.endpoint)).toEqual([
    'http://192.168.1.15:11434/v1',
    'https://api.openai.com/v1',
  ]);
  await mergeBackup(dest.db, parsed);
  expect(await activeSettings(dest.db)).toBeNull();
  expect(await preferredTarget(dest.db)).toBe('Ukrainian');
  parsed.settings.provider = 'openai';
  await mergeBackup(dest.db, parsed);
  expect(await activeSettings(dest.db)).toMatchObject({
    provider: 'openai',
    endpoint: 'https://api.openai.com/v1',
  });
  parsed.settings.provider = null;
  parsed.settings.profiles = [];
  parsed.settings.target_language = 'Georgian';
  await mergeBackup(dest.db, parsed);
  expect(await activeSettings(dest.db)).toBeNull();
  expect(await preferredTarget(dest.db)).toBe('Georgian');
});

test('a fresh library without saved settings can be backed up and imported', async () => {
  const data = parseBackup(await exportBackup(dest.db));
  expect(data.settings).toMatchObject({ provider: null, profiles: [], target_language: 'English' });
  await mergeBackup(dest.db, data);
  expect(parseBackup(await exportBackup(dest.db))).toEqual(data);
});

test('natural keys win over different IDs and local edits win over stale corrections', async () => {
  dest.sql.exec(`
    INSERT INTO articles(id,canonical_url,title,html,plain_text,saved_at) VALUES
      ('local','https://example.org/article','Keep me','Now. Read the page.','Now. Read the page.',100),
      ('paste',NULL,'Local paste','Stay put.','Stay put.',103);
    INSERT INTO words(id,lemma,language,status) VALUES ('localword','page','en','known');
    INSERT INTO occurrences(id,article_id,word_id,surface,sentence,start_offset,before_text,after_text,translation,target_language,user_note,created_at)
       VALUES ('mine','local','localword','page','Read the page.',14,'Now. Read the ','.','ma page','French','Keep my edit',120);
    INSERT INTO occurrence_translations VALUES ('mine','spanish','My edit',NULL);
  `);
  const incoming = await backup();
  await mergeBackup(dest.db, incoming);
  await mergeBackup(dest.db, incoming);
  const merged = parseBackup(await exportBackup(dest.db));
  expect(merged.articles).toHaveLength(2);
  expect(merged.articles[0]).toMatchObject({ title: 'Keep me', folder: 'inbox', saved_at: 100 });
  expect(merged.words).toHaveLength(2);
  expect(merged.words[0]).toMatchObject({ status: 'known', id: 'localword' });
  expect(merged.occurrences).toHaveLength(4);
  expect(merged.occurrences[0]).toMatchObject({
    id: 'mine',
    user_note: 'Keep my edit',
    translation: 'ma page',
    target_language: 'French',
  });
  expect(merged.translations).toEqual([
    { occurrence_id: 'mine', target_language: 'spanish', translation: 'My edit', note: null },
    { occurrence_id: 'mine', target_language: 'Ukrainian', translation: 'сторінка', note: 'Note.' },
  ]);
  expect(merged.occurrences[2]).toMatchObject({ article_id: 'paste' });
});

test('unrelated ID collisions remap foreign keys even for detached entries', async () => {
  dest.sql.exec(`
    INSERT INTO articles(id,title,html,plain_text,saved_at) VALUES ('a','Other','Other','Other',5);
    INSERT INTO words(id,lemma,language,status) VALUES ('w','autre','fr','new');
    INSERT INTO occurrences(id,article_id,word_id,surface,sentence,start_offset,created_at)
       VALUES ('o','a','w','Other','Other',0,4),('d',NULL,NULL,'Other','Other',0,5);
  `);
  const data = await backup();
  await mergeBackup(dest.db, data);
  const once = await exportBackup(dest.db);
  await mergeBackup(dest.db, data);
  expect(await exportBackup(dest.db)).toEqual(once);
  const merged = parseBackup(once);
  expect(merged.occurrences).toHaveLength(6);
  const page = merged.occurrences.find((o) => o.surface === 'page')!;
  expect(page.id).not.toBe('o');
  expect(page.word_id).not.toBe('w');
  expect(page.article_id).not.toBe('a');
  expect(page.article_id).toBe(merged.articles.find((a) => a.title === 'A title')?.id);
  expect(merged.translations[0]?.occurrence_id).toBe(page.id);
  expect(dest.sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

test('missing anchors remain in vocabulary without a false underline on repeated imports', async () => {
  dest.sql.exec(`INSERT INTO articles(id,canonical_url,title,html,plain_text,saved_at)
    VALUES ('a','https://example.org/article','New','Unrelated text','Unrelated text',123)`);
  const data = await backup();
  await mergeBackup(dest.db, data);
  await mergeBackup(dest.db, data);
  const merged = parseBackup(await exportBackup(dest.db));
  expect(merged.occurrences).toHaveLength(4);
  expect(merged.occurrences[0]).toMatchObject({
    article_id: 'a',
    start_offset: null,
    sentence: 'Read the page.',
    translation: 'сторінка',
  });
});

test('merging answers fills a pending occurrence and keeps its existing personal note', async () => {
  const data = await backup();
  source.sql.exec(
    `UPDATE occurrences SET translation=NULL,word_id=NULL,user_note='Local',error_code='offline' WHERE id='o'`,
  );
  await mergeBackup(source.db, data);
  expect((await backup()).occurrences[0]).toMatchObject({
    translation: 'сторінка',
    word_id: 'w',
    user_note: 'Local',
    error_code: null,
  });
});

test('rejects invalid versions, untrusted fields, invalid relationships, settings and unsafe links before writing', async () => {
  const data = await backup();
  const first = data.articles[0]!;
  const settings = data.settings;
  const custom = settings.profiles.find((p) => p.provider === 'compatible')!;
  for (const changed of [
    { version: 2 },
    { format: 'anything' },
    { secret },
    { articles: [first, first] },
    { articles: [{ ...first, canonical_url: 'http://127.0.0.1/' }, data.articles[1]] },
    { articles: [{ ...first, progress: 2 }, data.articles[1]] },
    { articles: [{ ...first, html: '<img src="file:///no">' }, data.articles[1]] },
    { words: [] },
    { occurrences: [] },
    { translations: [...data.translations, ...data.translations] },
    { settings: { ...settings, profiles: [] } },
    { settings: { ...settings, profiles: [{ ...custom, key: secret }] } },
    {
      settings: {
        ...settings,
        profiles: [{ ...custom, endpoint: 'https://user:pass@example.org' }],
      },
    },
    {
      settings: {
        ...settings,
        profiles: [{ ...custom, endpoint: 'https://example.org?token=abc' }],
      },
    },
    { settings: { ...settings, target_language: 'sk-proj-01234567890123' } },
  ])
    expect(() => parseBackup(JSON.stringify({ ...data, ...changed }))).toThrow(
      'Invalid All Reader backup',
    );
  const begin = jest.spyOn(dest.db, 'withTransactionAsync');
  data.words[0]!.status = 'invalid' as 'known';
  await expect(mergeBackup(dest.db, data)).rejects.toThrow();
  expect(begin).not.toHaveBeenCalled();
});

test('a late write failure rolls back the articles, words, notes and settings together', async () => {
  const before = await exportBackup(dest.db);
  dest.sql.exec(
    "CREATE TRIGGER reject_settings BEFORE INSERT ON translation_settings BEGIN SELECT RAISE(ABORT,'Full'); END",
  );
  await expect(mergeBackup(dest.db, await backup())).rejects.toThrow('Full');
  expect(await exportBackup(dest.db)).toBe(before);
});

test('CSV includes every occurrence once and protects formulas, quotes and multiline notes', async () => {
  source.sql.exec(`
    INSERT INTO words(id,lemma,language,status) VALUES ('orphan','standalone','en','new');
    UPDATE words SET lemma='=1+1' WHERE id='w';
    UPDATE articles SET title='＠name' WHERE id='a';
    UPDATE occurrences SET translation='  +1',note='-1',user_note='two "quotes", here'||char(10)||'line two' WHERE id='o';
    UPDATE occurrences SET user_note=char(9)||'@SUM()' WHERE id='d';
  `);
  const csv = await exportVocabularyCsv(source.db);
  expect(csv.startsWith('\uFEFFlemma,language,status,')).toBe(true);
  expect(csv.split('\r\n').filter(Boolean)).toHaveLength(6);
  expect(csv).toContain('"standalone","en","new"');
  expect(csv).toContain(`"'=1+1","en","learning","page"`);
  expect(csv).toContain(`"'  +1","Ukrainian","'-1","two ""quotes"", here\nline two","'＠name"`);
  expect(csv).toContain(`"'\t@SUM()"`);
  expect(csv).toContain('"Stay put","Stay put."');
  expect(csv).toContain('"leaf","A leaf."');
});

test('restoring an article reattaches a saved passage without losing later corrections', async () => {
  const data = await backup();
  source.sql.exec(`DELETE FROM articles WHERE id='a';
    UPDATE occurrences SET translation='My later correction' WHERE id='o'`);
  const detached = await backup();
  await mergeBackup(source.db, data);
  await mergeBackup(source.db, detached);
  const merged = await backup();
  expect(merged.occurrences).toHaveLength(4);
  expect(merged.occurrences[0]).toMatchObject({
    article_id: 'a',
    id: 'o',
    translation: 'My later correction',
    start_offset: 9,
  });
});

test('separate readings of the same deleted passage stay distinct across repeated restores', async () => {
  source.sql
    .exec(`INSERT INTO occurrences(id,word_id,surface,sentence,start_offset,before_text,after_text,translation,target_language,user_note,created_at)
    VALUES ('later','d','leaf','A leaf.',2,'A ','.','feuille','French','A different time',121);`);
  const data = await backup();
  await mergeBackup(dest.db, data);
  await mergeBackup(dest.db, data);
  const merged = parseBackup(await exportBackup(dest.db));
  expect(merged.occurrences.filter((o) => o.surface === 'leaf')).toHaveLength(2);
});
