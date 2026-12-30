import type { SQLiteDatabase } from 'expo-sqlite';
import {
  articleImages,
  listArticles,
  writeTransaction,
  type Card,
  type SavedImage,
} from './articles';
import type { Folder } from './queries';

export type Reading = Pick<Card, 'id' | 'title' | 'minutes' | 'progress'>;

export function continueReading(db: SQLiteDatabase) {
  return db.getAllAsync<Reading>(`
    SELECT id, title, minutes, progress FROM articles
    WHERE folder <> 'archive' AND last_read_at IS NOT NULL
      AND reading_offset > 0 AND progress < 1
    ORDER BY last_read_at DESC, saved_at DESC, id LIMIT 1`);
}

// SQLite's built-in NOCASE only folds ASCII. Encode simple case pairs so
// e.g. a lowercase Ukrainian query also finds uppercase text. Quote GLOB's
// metacharacters so even a search for a literal "*" stays a substring search.
function containsPattern(query: string) {
  const pattern = Array.from(query, (letter) => {
    if ('*?['.includes(letter)) return '[' + letter + ']';
    const lower = letter.toLowerCase();
    const upper = letter.toUpperCase();
    if (lower === upper || Array.from(lower).length !== 1 || Array.from(upper).length !== 1)
      return letter;
    return '[' + lower + upper + ']';
  }).join('');
  return '*' + pattern + '*';
}

export async function searchArticles(db: SQLiteDatabase, folder: Folder, search: string) {
  const query = search.trim();
  if (!query) return listArticles(db, folder);
  // Search the full text on the device without moving entire articles across
  // the native bridge. Keep the same lightweight, newest-first cards.
  const matches = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM articles WHERE folder=?1 AND
       (title GLOB ?2 OR author GLOB ?2 OR canonical_url GLOB ?2 OR plain_text GLOB ?2)`,
    folder,
    containsPattern(query),
  );
  if (!matches.length) return [];
  const ids = new Set(matches.map(({ id }) => id));
  return (await listArticles(db, folder)).filter(({ id }) => ids.has(id));
}

export function moveArticle(db: SQLiteDatabase, id: string, folder: Folder) {
  return writeTransaction(db, async () => {
    const result = await db.runAsync('UPDATE articles SET folder=? WHERE id=?', folder, id);
    if (result.changes !== 1) throw new Error('Article unavailable');
  });
}

// Occurrences keep their sentences and lose only the article reference via
// ON DELETE SET NULL. Return file names for cleanup only after the commit.
export async function deleteArticle(db: SQLiteDatabase, id: string) {
  let images: SavedImage[] = [];
  await writeTransaction(db, async () => {
    images = await articleImages(db, id);
    const result = await db.runAsync('DELETE FROM articles WHERE id=?', id);
    if (result.changes !== 1) throw new Error('Article unavailable');
  });
  return images;
}
