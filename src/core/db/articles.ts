import type { SQLiteDatabase } from 'expo-sqlite';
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
      const used = new Set<number>();
      for (const anchor of old) {
        const next = relocate(body.plainText, anchor);
        if (next === null || used.has(next)) continue;
        used.add(next);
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
  'SELECT o.*,w.lemma,w.language FROM occurrences o LEFT JOIN words w ON w.id=o.word_id';
export function listWords(db: SQLiteDatabase) {
  return db.getAllAsync<Occurrence>(`${joined} WHERE o.id IN
 (SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY coalesce(word_id,id) ORDER BY created_at DESC,rowid DESC) AS rank FROM occurrences) WHERE rank=1)
 ORDER BY o.created_at DESC`);
}
export function occurrenceAt(db: SQLiteDatabase, articleId: string, start: number) {
  return db.getFirstAsync<Occurrence>(
    `${joined} WHERE article_id=? AND start_offset=?`,
    articleId,
    start,
  );
}
export async function rememberTap(
  db: SQLiteDatabase,
  article: Article,
  tap: { start: number; surface: string; sentence: string },
  id: string,
) {
  const { start, surface, sentence } = tap;
  await db.runAsync(
    `INSERT INTO occurrences(id,article_id,surface,sentence,start_offset,before_text,after_text,created_at)
 VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(article_id,start_offset) DO NOTHING`,
    id,
    article.id,
    surface,
    sentence,
    start,
    article.plain_text.slice(Math.max(0, start - 32), start),
    article.plain_text.slice(start + surface.length, start + surface.length + 32),
    Date.now(),
  );
  const saved = await occurrenceAt(db, article.id, start);
  if (!saved) throw new Error('Missing occurrence');
  return saved;
}
export async function finishTap(
  db: SQLiteDatabase,
  id: string,
  wordId: string,
  language: string,
  result: { lemma: string; translation: string; note?: string },
) {
  await writeTransaction(db, async () => {
    await db.runAsync(
      'INSERT INTO words(id,lemma,language) VALUES (?,?,?) ON CONFLICT(lemma,language) DO NOTHING',
      wordId,
      result.lemma,
      language,
    );
    await db.runAsync(
      `UPDATE occurrences SET word_id=(SELECT id FROM words WHERE lemma=? AND language=?),translation=?,note=?,target_language='demo' WHERE id=?`,
      result.lemma,
      language,
      result.translation,
      result.note ?? null,
      id,
    );
  });
}
