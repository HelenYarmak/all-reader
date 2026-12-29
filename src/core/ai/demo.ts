import { t } from '@/i18n';
import {
  finishTap,
  occurrenceAt,
  rememberTap,
  type Article,
  type Occurrence,
} from '@/core/db/articles';
import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';

export type TranslationInput = {
  text: string;
  sentence: string;
  sourceLang?: string;
  targetLang: string;
};
export type TranslationResult = { translation: string; lemma: string; note?: string };
export interface TranslationProvider {
  id: string;
  validate(config: Record<string, string>): Promise<{ valid: boolean }>;
  translate(input: TranslationInput, signal: AbortSignal): Promise<TranslationResult>;
}

export const demoProvider: TranslationProvider = {
  id: 'demo',
  async validate() {
    return { valid: true };
  },
  async translate({ text }, signal) {
    if (signal.aborted) throw new Error('Canceled');
    return {
      lemma: text.normalize('NFC').toLowerCase(),
      translation: t.demoTranslation,
      note: t.demoExplanation,
    };
  },
};
const running = new Map<string, Promise<Occurrence>>();
export function translateTap(
  db: SQLiteDatabase,
  article: Article,
  tap: { start: number; surface: string; sentence: string },
  retry = false,
  provider: TranslationProvider = demoProvider,
) {
  const key = article.id + ':' + tap.start;
  const current = running.get(key);
  if (current) return current;
  async function translate() {
    const saved = await occurrenceAt(db, article.id, tap.start);
    if (saved && (saved.translation || !retry)) return saved;
    const entry = saved ?? (await rememberTap(db, article, tap, randomUUID()));
    if (entry.translation) return entry;
    const language = article.language || 'und';
    const result = await provider.translate(
      { text: tap.surface, sentence: tap.sentence, sourceLang: language, targetLang: 'demo' },
      new AbortController().signal,
    );
    await finishTap(db, entry.id, randomUUID(), language, result);
    const updated = await occurrenceAt(db, article.id, tap.start);
    if (!updated) throw new Error('Missing occurrence');
    return updated;
  }
  const task = translate().finally(() => running.delete(key));
  running.set(key, task);
  return task;
}
