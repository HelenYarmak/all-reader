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
  `
  -- An overlapping phrase and its first word can have the same starting offset.
  CREATE TABLE occurrences_v3 (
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
    user_note TEXT,
    error_code TEXT,
    created_at INTEGER NOT NULL,
    UNIQUE (article_id, start_offset, surface)
  );
  INSERT INTO occurrences_v3
   (id,article_id,word_id,surface,sentence,start_offset,before_text,after_text,translation,target_language,note,created_at)
   SELECT id,article_id,word_id,surface,sentence,start_offset,before_text,after_text,translation,target_language,note,created_at FROM occurrences;
  -- Preserve the marks and sentences, but never treat a demo answer as paid data.
  UPDATE occurrences_v3 SET translation=NULL,note=NULL,word_id=NULL,target_language=NULL WHERE target_language='demo';
  DELETE FROM words WHERE id IN (SELECT word_id FROM occurrences WHERE target_language='demo')
    AND NOT EXISTS (SELECT 1 FROM occurrences_v3 WHERE word_id=words.id);
  DROP TABLE occurrences;
  ALTER TABLE occurrences_v3 RENAME TO occurrences;
  CREATE INDEX occurrences_by_word ON occurrences(word_id, created_at DESC);
  CREATE INDEX occurrences_by_article ON occurrences(article_id,start_offset);

  CREATE TABLE translation_cache (
    fingerprint TEXT PRIMARY KEY NOT NULL,
    translation TEXT NOT NULL,
    lemma TEXT NOT NULL,
    note TEXT
  );
  CREATE TABLE translation_profiles (
    provider TEXT PRIMARY KEY NOT NULL CHECK(provider IN ('openai','anthropic','compatible')),
    model TEXT NOT NULL, endpoint TEXT NOT NULL
  );
  CREATE TABLE translation_settings (
    id INTEGER PRIMARY KEY CHECK(id=1),
    provider TEXT NOT NULL REFERENCES translation_profiles(provider),
    target_language TEXT NOT NULL
  );
  `,
  `
  -- The reader can choose a language before a provider has been set up.
  CREATE TABLE translation_settings_v4 (
    id INTEGER PRIMARY KEY CHECK(id=1),
    provider TEXT REFERENCES translation_profiles(provider),
    target_language TEXT NOT NULL
  );
  INSERT INTO translation_settings_v4 SELECT id,provider,target_language FROM translation_settings;
  DROP TABLE translation_settings;
  ALTER TABLE translation_settings_v4 RENAME TO translation_settings;

  -- Keep the current answer on the occurrence for Vocabulary. Preserve other
  -- answers (including manual corrections) locally for offline switching.
  CREATE TABLE occurrence_translations (
    occurrence_id TEXT NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
    target_language TEXT NOT NULL COLLATE NOCASE,
    translation TEXT NOT NULL,
    note TEXT,
    PRIMARY KEY (occurrence_id,target_language)
  );
  UPDATE occurrences SET target_language=COALESCE(
    (SELECT target_language FROM translation_settings WHERE id=1), 'English'
  ) WHERE translation IS NOT NULL AND target_language IS NULL;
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
