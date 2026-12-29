import type { SQLiteDatabase } from 'expo-sqlite';
import type { ErrorCode, TranslationResult } from '@/core/ai/providers';
import { randomUUID } from 'expo-crypto';
import type { ArticleBody } from '@/core/extractor/content';
import { relocate } from '@/core/anchors';
import type { Folder } from './queries';

export type SavedImage = { position: number; source_url: string; filename: string | null };
export type Article = {
  id: string;
  canonical_url: string | null;
  title: string;
  author: string | null;
  published_at: string | null;
  language: string | null;
  saved_at: number;
  folder: Folder;
  progress: number;
  reading_offset: number;
  last_read_at: number | null;
  plain_text: string;
  html: string;
};
export type Card = Omit<Article, 'html' | 'plain_text'> & {
  excerpt: string;
  minutes: number;
  thumbnail: string | null;
};
export type Anchor = {
  surface: string;
  start_offset: number | null;
  before_text: string;
  after_text: string;
};
export type Occurrence = Anchor & {
  id: string;
  article_id: string | null;
  sentence: string;
  translation: string | null;
  word_id: string | null;
  user_note: string | null;
  target_language: string | null;
  error_code: ErrorCode | null;
  status: 'new' | 'learning' | 'known' | null;
  note: string | null;
  lemma: string | null;
  language: string | null;
};
export type Typography = {
  font_size: number;
  line_spacing: number;
  font_family: 'serif' | 'sans-serif';
};
export const defaultTypography: Typography = {
  font_size: 21,
  line_spacing: 1.65,
  font_family: 'serif',
};

export function readingTime(text: string) {
  return Math.max(
    1,
    Math.ceil(
      Math.max(
        text.trim().split(/\s+/).length / 220,
        text.replace(/[^\u3000-\u9fff]/g, '').length / 400,
      ),
    ),
  );
}
export function findByLink(db: SQLiteDatabase, url: string) {
  return db.getFirstAsync<{ id: string }>('SELECT id FROM articles WHERE canonical_url=?', url);
}
export function listArticles(db: SQLiteDatabase, folder: Folder) {
  return db.getAllAsync<Card>(
    `
 SELECT id,canonical_url,title,author,published_at,language,saved_at,folder,progress,reading_offset,last_read_at,
 substr(plain_text,1,240) AS excerpt,minutes,
 (SELECT filename FROM images WHERE article_id=articles.id AND filename IS NOT NULL ORDER BY position LIMIT 1) AS thumbnail
 FROM articles WHERE folder=? ORDER BY saved_at DESC`,
    folder,
  );
}
export function articleImages(db: SQLiteDatabase, id: string) {
  return db.getAllAsync<SavedImage>(
    'SELECT position, source_url, filename FROM images WHERE article_id=? ORDER BY position',
    id,
  );
}
export async function readArticle(db: SQLiteDatabase, id: string) {
  const article = await db.getFirstAsync<Article>('SELECT * FROM articles WHERE id=?', id);
  if (!article) throw new Error('Article unavailable');
  const images = await articleImages(db, id);
  const marks = await db.getAllAsync<Occurrence>(
    `${joined} WHERE article_id=? AND start_offset IS NOT NULL ORDER BY start_offset`,
    id,
  );
  const typography =
    (await db.getFirstAsync<Typography>(
      'SELECT font_size,line_spacing,font_family FROM preferences WHERE id=1',
    )) ?? defaultTypography;
  return { article, images, marks, typography };
}
export function setTypography(db: SQLiteDatabase, style: Typography) {
  return db.runAsync(
    'UPDATE preferences SET font_size=?,line_spacing=?,font_family=? WHERE id=1',
    style.font_size,
    style.line_spacing,
    style.font_family,
  );
}
export function savePosition(db: SQLiteDatabase, id: string, offset: number, progress: number) {
  return db.runAsync(
    'UPDATE articles SET reading_offset=?,progress=?,last_read_at=? WHERE id=?',
    offset,
    progress,
    Date.now(),
    id,
  );
}

// Only one writer may begin a transaction on a given Expo connection.
const queue = new WeakMap<SQLiteDatabase, Promise<void>>();
export async function writeTransaction(db: SQLiteDatabase, fn: () => Promise<void>) {
  const pending = (queue.get(db) ?? Promise.resolve()).then(() => db.withTransactionAsync(fn));
  queue.set(
    db,
    pending.catch(() => undefined),
  );
  await pending;
}

export async function saveArticle(
  db: SQLiteDatabase,
  id: string,
  url: string | null,
  body: ArticleBody,
  images: SavedImage[],
  replace = false,
) {
  const fields = [
    body.title,
    body.author,
    body.published,
    body.language,
    body.html,
    body.plainText,
    readingTime(body.plainText),
  ];
  await writeTransaction(db, async () => {
    if (replace) {
      const old = await db.getAllAsync<Anchor & { id: string }>(
        'SELECT id,surface,start_offset,before_text,after_text FROM occurrences WHERE article_id=?',
        id,
      );
      const result = await db.runAsync(
        `UPDATE articles SET title=?,author=?,published_at=?,language=?,html=?,plain_text=?,minutes=? WHERE id=?`,
        ...fields,
        id,
      );
      if (result.changes !== 1) throw new Error('Article removed');
      await db.runAsync('UPDATE occurrences SET start_offset=NULL WHERE article_id=?', id);
      await db.runAsync('DELETE FROM images WHERE article_id=?', id);
      const used = new Set<string>();
      for (const anchor of old) {
        const next = relocate(body.plainText, anchor);
        if (next === null) continue;
        const place = next + ':' + anchor.surface;
        if (used.has(place)) continue;
        used.add(place);
        await db.runAsync(
          'UPDATE occurrences SET start_offset=?,before_text=?,after_text=? WHERE id=?',
          next,
          body.plainText.slice(Math.max(0, next - 32), next),
          body.plainText.slice(next + anchor.surface.length, next + anchor.surface.length + 32),
          anchor.id,
        );
      }
    } else {
      await db.runAsync(
        `INSERT INTO articles(id,canonical_url,title,author,published_at,language,html,plain_text,minutes,saved_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        id,
        url,
        ...fields,
        Date.now(),
      );
    }
    for (const image of images)
      await db.runAsync(
        'INSERT INTO images(article_id,position,source_url,filename) VALUES (?,?,?,?)',
        id,
        image.position,
        image.source_url,
        image.filename,
      );
  });
}

const joined =
  'SELECT o.*,w.lemma,w.language,w.status FROM occurrences o LEFT JOIN words w ON w.id=o.word_id';
export function listWords(db: SQLiteDatabase) {
  return db.getAllAsync<Occurrence>(`${joined} WHERE o.id IN
 (SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY coalesce(word_id,id) ORDER BY created_at DESC,rowid DESC) AS rank FROM occurrences) WHERE rank=1)
 ORDER BY o.created_at DESC`);
}
export function occurrenceAt(
  db: SQLiteDatabase,
  articleId: string,
  start: number,
  surface: string,
) {
  return db.getFirstAsync<Occurrence>(
    joined + ' WHERE article_id=? AND start_offset=? AND surface=?',
    articleId,
    start,
    surface,
  );
}
async function occurrenceById(db: SQLiteDatabase, id: string) {
  const row = await db.getFirstAsync<Occurrence>(joined + ' WHERE o.id=?', id);
  if (!row) throw new Error('Missing occurrence');
  return row;
}
export async function rememberTap(
  db: SQLiteDatabase,
  article: Article,
  tap: { start: number; surface: string; sentence: string },
) {
  const { start, surface, sentence } = tap;
  await writeTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO occurrences(id,article_id,surface,sentence,start_offset,before_text,after_text,created_at)
  VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(article_id,start_offset,surface) DO NOTHING`,
      randomUUID(),
      article.id,
      surface,
      sentence,
      start,
      article.plain_text.slice(Math.max(0, start - 32), start),
      article.plain_text.slice(start + surface.length, start + surface.length + 32),
      Date.now(),
    );
  });
  const saved = await occurrenceAt(db, article.id, start, surface);
  if (!saved) throw new Error('Missing occurrence');
  return saved;
}
async function wordFor(db: SQLiteDatabase, lemma: string, language: string) {
  await db.runAsync(
    'INSERT INTO words(id,lemma,language) VALUES (?,?,?) ON CONFLICT(lemma,language) DO NOTHING',
    randomUUID(),
    lemma,
    language,
  );
  const word = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM words WHERE lemma=? AND language=?',
    lemma,
    language,
  );
  if (!word) throw new Error('Missing word');
  return word.id;
}
export async function savedAnswer(db: SQLiteDatabase, id: string, target: string) {
  return db.getFirstAsync<{ translation: string; note: string | null }>(
    'SELECT translation,note FROM occurrence_translations WHERE occurrence_id=? AND target_language=?',
    id,
    target,
  );
}
export async function finishTap(
  db: SQLiteDatabase,
  id: string,
  language: string,
  target: string,
  result: TranslationResult,
) {
  await writeTransaction(db, async () => {
    const saved = await occurrenceById(db, id);
    if (saved.translation && saved.target_language) {
      if (saved.target_language.toLowerCase() === target.toLowerCase()) return;
      // Preserve the actual displayed text, which can differ from the provider cache.
      await db.runAsync(
        'INSERT OR REPLACE INTO occurrence_translations(occurrence_id,target_language,translation,note) VALUES (?,?,?,?)',
        id,
        saved.target_language,
        saved.translation,
        saved.note,
      );
      await db.runAsync(
        'DELETE FROM occurrence_translations WHERE occurrence_id=? AND target_language=?',
        id,
        target,
      );
    }
    const wordId = saved.word_id ?? (await wordFor(db, result.lemma.normalize('NFC'), language));
    await db.runAsync(
      'UPDATE occurrences SET word_id=?,translation=?,note=?,target_language=?,error_code=NULL WHERE id=?',
      wordId,
      result.translation,
      result.note ?? null,
      target,
      id,
    );
  });
  return occurrenceById(db, id);
}
export async function failTap(db: SQLiteDatabase, id: string, code: ErrorCode, target?: string) {
  await writeTransaction(db, async () => {
    await db.runAsync(
      'UPDATE occurrences SET error_code=?,target_language=coalesce(?,target_language) WHERE id=? AND translation IS NULL',
      code,
      target ?? null,
      id,
    );
  });
  return occurrenceById(db, id);
}
export async function updateOccurrence(
  db: SQLiteDatabase,
  id: string,
  changes: { translation?: string; user_note?: string; status?: NonNullable<Occurrence['status']> },
) {
  await writeTransaction(db, async () => {
    const entry = await occurrenceById(db, id);
    let wordId = entry.word_id;
    if (changes.translation !== undefined) {
      const text = changes.translation.trim();
      if (!text || text.length > 500) throw new Error('Invalid translation');
      if (!wordId) {
        const row = await db.getFirstAsync<{ language: string | null }>(
          'SELECT language FROM articles WHERE id=?',
          entry.article_id,
        );
        wordId = await wordFor(
          db,
          entry.surface.normalize('NFC').toLowerCase(),
          row?.language || 'und',
        );
      }
      await db.runAsync(
        'UPDATE occurrences SET translation=?,word_id=?,error_code=NULL WHERE id=?',
        text,
        wordId,
        id,
      );
    }
    if (changes.user_note !== undefined) {
      if (changes.user_note.length > 1000) throw new Error('Invalid note');
      await db.runAsync(
        'UPDATE occurrences SET user_note=? WHERE id=?',
        changes.user_note.trim() || null,
        id,
      );
    }
    if (changes.status && wordId)
      await db.runAsync('UPDATE words SET status=? WHERE id=?', changes.status, wordId);
  });
  return occurrenceById(db, id);
}
export async function removeOccurrence(db: SQLiteDatabase, id: string) {
  await writeTransaction(db, async () => {
    const entry = await occurrenceById(db, id);
    await db.runAsync('DELETE FROM occurrences WHERE id=?', id);
    if (entry.word_id)
      await db.runAsync(
        'DELETE FROM words WHERE id=? AND NOT EXISTS(SELECT 1 FROM occurrences WHERE word_id=?)',
        entry.word_id,
        entry.word_id,
      );
  });
}
