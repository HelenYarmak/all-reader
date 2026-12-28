import type { SQLiteDatabase } from 'expo-sqlite';

export const folders = ['inbox', 'later', 'archive'] as const;
export type Folder = (typeof folders)[number];
export type Theme = 'dark' | 'light';
export type Summary = Record<Folder, number> & { vocabulary: number; theme: Theme };

export async function readSummary(db: Pick<SQLiteDatabase, 'getFirstAsync'>) {
  const result = await db.getFirstAsync<Summary>(`
    SELECT theme,
      (SELECT count(*) FROM articles WHERE folder='inbox') AS inbox,
      (SELECT count(*) FROM articles WHERE folder='later') AS later,
      (SELECT count(*) FROM articles WHERE folder='archive') AS archive,
      (SELECT count(*) FROM words) +
        (SELECT count(*) FROM occurrences WHERE word_id IS NULL) AS vocabulary
    FROM preferences WHERE id=1
  `);
  if (!result) throw new Error('Missing preferences');
  return result;
}

export async function saveTheme(db: Pick<SQLiteDatabase, 'runAsync'>, theme: Theme) {
  const result = await db.runAsync('UPDATE preferences SET theme = ? WHERE id = 1', theme);
  if (result.changes !== 1) throw new Error('Preference update failed');
}
