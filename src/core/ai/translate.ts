import { digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import {
  failTap,
  finishTap,
  occurrenceAt,
  rememberTap,
  savedAnswer,
  writeTransaction,
  type Article,
  type Occurrence,
} from '@/core/db/articles';
import {
  activeSettings,
  credentials,
  normalizeSettings,
  preferredTarget,
  selectTarget,
  type Settings,
} from './settings';
import {
  createProvider,
  TranslationError,
  type TranslationInput,
  type TranslationResult,
} from './providers';

type Tap = { start: number; surface: string; sentence: string };
type Work<T> = WeakMap<SQLiteDatabase, Map<string, Promise<T>>>;
const lookups: Work<Occurrence> = new WeakMap();
const requests: Work<TranslationResult> = new WeakMap();

export async function settleLookups(db: SQLiteDatabase) {
  await Promise.allSettled(lookups.get(db)?.values() ?? []);
}

function once<T>(jobs: Work<T>, db: SQLiteDatabase, id: string, run: () => Promise<T>) {
  const tasks = jobs.get(db) ?? new Map<string, Promise<T>>();
  jobs.set(db, tasks);
  const active = tasks.get(id);
  if (active) return active;
  const task = run().finally(() => tasks.delete(id));
  tasks.set(id, task);
  return task;
}

function context(article: Article, tap: Tap) {
  // Do not turn a single-sentence clipping into a full-document request.
  const full = article.plain_text.trim();
  if (tap.surface.trim() === full) throw new TranslationError('config');
  if (tap.sentence.trim() !== full) return tap.sentence;
  const at = tap.start - article.plain_text.indexOf(full);
  const end = at + tap.surface.length;
  // Drop the farthest word while keeping the selection and nearby context.
  if (at > full.length - end) {
    const firstSpace = full.indexOf(' ');
    return full.slice(firstSpace < 0 ? at : Math.min(at, firstSpace + 1));
  }
  return full.slice(0, Math.max(end, full.lastIndexOf(' ')));
}
function resultFor(
  db: SQLiteDatabase,
  settings: Settings,
  input: TranslationInput,
  fingerprint: string,
) {
  return once(requests, db, fingerprint, async () => {
    const saved = await db.getFirstAsync<TranslationResult>(
      'SELECT translation,lemma,note FROM translation_cache WHERE fingerprint=?',
      fingerprint,
    );
    if (saved) return saved;
    const provider = createProvider(await credentials(settings));
    const result = await provider.translate(input, new AbortController().signal);
    await writeTransaction(db, async () => {
      await db.runAsync(
        'INSERT OR IGNORE INTO translation_cache(fingerprint,translation,lemma,note) VALUES (?,?,?,?)',
        fingerprint,
        result.translation,
        result.lemma,
        result.note ?? null,
      );
    });
    return result;
  });
}

export function translateTap(
  db: SQLiteDatabase,
  article: Article,
  tap: Tap,
  retry = false,
  changeTo?: string,
) {
  return once(lookups, db, JSON.stringify([article.id, tap.start, tap.surface]), async () => {
    const old = await occurrenceAt(db, article.id, tap.start, tap.surface);
    // Opening a saved mark must not silently translate it again after a settings change.
    if (!changeTo && old && (old.translation || (old.error_code && !retry))) return old;
    const entry = old ?? (await rememberTap(db, article, tap));
    let target: string | undefined;
    try {
      if (changeTo) {
        target = await selectTarget(db, changeTo);
        if (entry.translation && entry.target_language?.toLowerCase() === target.toLowerCase())
          return entry;
        const previous = await savedAnswer(db, entry.id, target);
        if (previous && entry.lemma) {
          return await finishTap(db, entry.id, article.language || 'und', target, {
            ...previous,
            lemma: entry.lemma,
            note: previous.note ?? undefined,
          });
        }
      }
      const active = await activeSettings(db);
      target ??= active?.target ?? (await preferredTarget(db));
      if (!active) throw new TranslationError('key');
      const settings = normalizeSettings({ ...active, target });
      const input: TranslationInput = {
        text: tap.surface,
        sentence: context(article, tap),
        sourceLang: article.language ?? undefined,
        targetLang: settings.target,
      };
      const fingerprint = await digestStringAsync(
        CryptoDigestAlgorithm.SHA256,
        JSON.stringify([
          input.text,
          input.sentence,
          input.sourceLang,
          input.targetLang,
          settings.provider,
          settings.endpoint,
          settings.model,
        ]),
      );
      const result = await resultFor(db, settings, input, fingerprint);
      return await finishTap(db, entry.id, article.language || 'und', settings.target, result);
    } catch (error) {
      const code = error instanceof TranslationError ? error.code : 'storage';
      // Show the error alongside the prior answer. A failed switch must never
      // hide or overwrite a working translation in the library.
      return entry.translation
        ? { ...entry, error_code: code }
        : failTap(db, entry.id, code, target);
    }
  });
}
