import { migrate, schemaVersion } from '@/core/db/migrations';
import { readSummary, saveTheme } from '@/core/db/queries';
import { openTestDb } from './database';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

let fixture: ReturnType<typeof openTestDb>;
beforeEach(() => {
  fixture = openTestDb();
});
afterEach(() => fixture.sql.close());

test('a fresh database migrates once and persists the theme after reopening', async () => {
  const folder = mkdtempSync(join(process.cwd(), '.db-test-'));
  const path = join(folder, 'library.db');
  try {
    const first = openTestDb(path);
    try {
      await migrate(first.db);
      expect(await readSummary(first.db)).toEqual({
        theme: 'dark',
        inbox: 0,
        later: 0,
        archive: 0,
        vocabulary: 0,
      });
      await saveTheme(first.db, 'light');
    } finally {
      first.sql.close();
    }
    const next = openTestDb(path);
    try {
      await migrate(next.db);
      expect((await readSummary(next.db)).theme).toBe('light');
      expect(next.sql.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
      expect(next.sql.prepare('PRAGMA user_version').get()).toEqual({
        user_version: schemaVersion,
      });
    } finally {
      next.sql.close();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('upgrading a stage 2 library keeps anchors and real answers, but retires demo answers', async () => {
  const { db, sql } = fixture;
  // Run the two shipped migrations to create a database identical to the preview's.
  const exec = db.execAsync.bind(db);
  let step = 0;
  await migrate({
    getFirstAsync: db.getFirstAsync.bind(db),
    withTransactionAsync: db.withTransactionAsync.bind(db),
    execAsync: async (source) => {
      if (source.startsWith('PRAGMA foreign_keys')) return exec(source);
      if (++step <= 2) return exec(source);
    },
  });
  sql.exec(`
 PRAGMA user_version=2;
 INSERT INTO articles(id,title,html,plain_text,saved_at) VALUES ('a','Test','Turn a page.','Turn a page.',1);
 INSERT INTO words(id,lemma,language) VALUES ('w','page','en'),('t','turn','en');
 INSERT INTO occurrences(id,article_id,word_id,surface,sentence,start_offset,before_text,after_text,translation,target_language,note,created_at)
 VALUES ('x','a','w','page','Turn a page.',7,'Turn a ','.','Placeholder','demo','Example',1),
 ('y','a','t','Turn','Turn a page.',0,'',' a page.','Pasa','Spanish','Una orden.',2);
 `);
  await migrate(db);
  await migrate(db);
  expect(sql.prepare('SELECT * FROM occurrences ORDER BY id').all()).toMatchObject([
    {
      id: 'x',
      article_id: 'a',
      word_id: null,
      sentence: 'Turn a page.',
      start_offset: 7,
      before_text: 'Turn a ',
      after_text: '.',
      translation: null,
      target_language: null,
      note: null,
      error_code: null,
    },
    { id: 'y', word_id: 't', translation: 'Pasa', target_language: 'Spanish', note: 'Una orden.' },
  ]);
  expect(sql.prepare('SELECT id FROM words').all()).toEqual([{ id: 't' }]);
  expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

test('rejects a future schema without downgrading it', async () => {
  fixture.sql.exec('PRAGMA user_version=9999');
  await expect(migrate(fixture.db)).rejects.toThrow('Unsupported');
  expect(fixture.sql.prepare('PRAGMA user_version').get()).toEqual({ user_version: 9999 });
});

test('a failed migration rolls back earlier statements and leaves the version untouched', async () => {
  const { sql, db } = fixture;
  sql.exec('CREATE TABLE words (id TEXT)');
  await expect(migrate(db)).rejects.toThrow();
  expect(sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).toEqual([
    { name: 'words' },
  ]);
  expect(sql.prepare('PRAGMA user_version').get()).toEqual({ user_version: 0 });
  sql.exec('DROP TABLE words');
  await migrate(db);
  expect((await readSummary(db)).theme).toBe('dark');
});

test('words are unique within a language and preserve context after article deletion', async () => {
  const { db, sql } = fixture;
  await migrate(db);
  sql.exec(`
 INSERT INTO articles(id,title,html,plain_text,saved_at) VALUES ('a','Test','safe','safe',1);
 INSERT INTO words(id,lemma,language) VALUES ('w','page','en'),('f','page','fr');
 INSERT INTO occurrences(id,article_id,word_id,surface,sentence,start_offset,translation,created_at)
 VALUES ('x','a','w','page','Turn a page.',7,'página',1),('y','a',NULL,'Turn','Turn a page.',0,NULL,1);
 `);
  expect(() =>
    sql.exec("INSERT INTO words(id,lemma,language) VALUES ('dup','page','en')"),
  ).toThrow();
  expect(() =>
    sql.exec("UPDATE occurrences SET start_offset=7,surface='page' WHERE id='y'"),
  ).toThrow();
  expect((await readSummary(db)).inbox).toBe(1);
  sql.exec("DELETE FROM articles WHERE id='a'");
  expect(
    sql
      .prepare('SELECT article_id,word_id,sentence,translation FROM occurrences ORDER BY id')
      .all(),
  ).toEqual([
    { article_id: null, word_id: 'w', sentence: 'Turn a page.', translation: 'página' },
    { article_id: null, word_id: null, sentence: 'Turn a page.', translation: null },
  ]);
  expect(await readSummary(db)).toMatchObject({ inbox: 0, vocabulary: 3 });
});

test('the initial settings table only accepts a theme and has no generic secret field', async () => {
  const { db, sql } = fixture;
  await migrate(db);
  expect(
    sql
      .prepare("PRAGMA table_info('preferences')")
      .all()
      .map((row) => row.name),
  ).toEqual(['id', 'theme', 'font_size', 'line_spacing', 'font_family']);
  expect(() => sql.exec("UPDATE preferences SET theme='unknown'")).toThrow();
});
