import type { SQLiteDatabase } from 'expo-sqlite';

// Append new versions. Never change SQL that has already shipped.
const migrations = [
  `
  CREATE TABLE preferences (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light'))
  );
  INSERT INTO preferences (id) VALUES (1);

  CREATE TABLE articles (
    id TEXT PRIMARY KEY NOT NULL,
    canonical_url TEXT UNIQUE,
    title TEXT NOT NULL,
    author TEXT,
    published_at TEXT,
    language TEXT,
    html TEXT NOT NULL,
    plain_text TEXT NOT NULL,
    saved_at INTEGER NOT NULL,
    folder TEXT NOT NULL DEFAULT 'inbox' CHECK (folder IN ('inbox','later','archive')),
    progress REAL NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 1),
    reading_offset INTEGER NOT NULL DEFAULT 0 CHECK (reading_offset >= 0)
  );
  CREATE INDEX articles_by_folder ON articles(folder, saved_at DESC);

  CREATE TABLE words (
    id TEXT PRIMARY KEY NOT NULL,
    lemma TEXT NOT NULL,
    language TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','learning','known')),
    UNIQUE (lemma, language)
  );

  CREATE TABLE occurrences (
    id TEXT PRIMARY KEY NOT NULL,
    article_id TEXT REFERENCES articles(id) ON DELETE SET NULL,
    word_id TEXT REFERENCES words(id) ON DELETE SET NULL,
    surface TEXT NOT NULL,
    sentence TEXT NOT NULL,
    start_offset INTEGER CHECK (start_offset >= 0),
    before_text TEXT NOT NULL DEFAULT '',
    after_text TEXT NOT NULL DEFAULT '',
    translation TEXT,
    target_language TEXT,
    note TEXT,
    created_at INTEGER NOT NULL,
    UNIQUE (article_id, start_offset)
  );
  CREATE INDEX occurrences_by_word ON occurrences(word_id, created_at DESC);
  `,
  `
  ALTER TABLE articles ADD COLUMN last_read_at INTEGER;
  ALTER TABLE articles ADD COLUMN minutes INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE preferences ADD COLUMN font_size INTEGER NOT NULL DEFAULT 21;
  ALTER TABLE preferences ADD COLUMN line_spacing REAL NOT NULL DEFAULT 1.65;
  ALTER TABLE preferences ADD COLUMN font_family TEXT NOT NULL DEFAULT 'serif';
  CREATE TABLE images (
    article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    source_url TEXT NOT NULL,
    filename TEXT,
    PRIMARY KEY (article_id, position)
  );
  CREATE INDEX occurrences_by_article ON occurrences(article_id, start_offset);
  `,
] as const;

export const schemaVersion = migrations.length;

type MigrationDb = Pick<SQLiteDatabase, 'execAsync' | 'getFirstAsync' | 'withTransactionAsync'>;

// The connection is private to startup until this completes. Foreign keys must
// be enabled on each open, outside the migration transaction.
export async function migrate(db: MigrationDb) {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (!row || row.user_version < 0 || row.user_version > schemaVersion) {
    throw new Error('Unsupported database version');
  }
  if (row.user_version === schemaVersion) return;
  await db.withTransactionAsync(async () => {
    for (const sql of migrations.slice(row.user_version)) {
      await db.execAsync(sql);
    }
    await db.execAsync(`PRAGMA user_version = ${schemaVersion}`);
  });
}
