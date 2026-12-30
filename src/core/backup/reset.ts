import type { SQLiteDatabase } from 'expo-sqlite';
import { forgetKey } from '@/core/ai/settings';
import { settleLookups } from '@/core/ai/translate';
import { writeTransaction } from '@/core/db/articles';
import { clearMedia } from '@/core/extractor/images';
import { clearExportCache } from './files';

export async function eraseData(db: SQLiteDatabase) {
  // A translation started before closing the reader can still be writing to the cache.
  await settleLookups(db);
  await writeTransaction(db, async () => {
    await db.execAsync(
      'DELETE FROM occurrence_translations; DELETE FROM occurrences; DELETE FROM words; ' +
        'DELETE FROM images; DELETE FROM articles; DELETE FROM translation_cache; ' +
        'DELETE FROM translation_settings; DELETE FROM translation_profiles; ' +
        'DELETE FROM preferences; INSERT INTO preferences (id) VALUES (1);',
    );
  });
  const result = await Promise.allSettled([
    forgetKey('openai'),
    forgetKey('anthropic'),
    forgetKey('compatible'),
    Promise.resolve().then(clearMedia),
    Promise.resolve().then(clearExportCache),
  ]);
  if (result.some((item) => item.status === 'rejected')) throw new Error('Cleanup incomplete');
}
