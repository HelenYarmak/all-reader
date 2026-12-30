import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { t } from '@/i18n';
import { relocate } from '@/core/anchors';
import { writeTransaction } from '@/core/db/articles';
import {
  type Backup,
  articleFields,
  occurrenceFields,
  preferenceFields,
  profileFields,
  translationFields,
  validate,
  wordFields,
} from './schema';

export type { Backup };

type Article = Backup['articles'][number];
type Occurrence = Backup['occurrences'][number];
type Settings = Backup['settings'];
const fields = { articles: articleFields, words: wordFields, occurrences: occurrenceFields };

function columns(shape: object) {
  return Object.keys(shape).join(',');
}

export function parseBackup(text: string): Backup {
  try {
    return validate(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch {
    // A JSON parser error can quote pieces of a user's file.
    throw new Error('Invalid All Reader backup');
  }
}

export async function exportBackup(db: SQLiteDatabase): Promise<string> {
  let json = '';
  await writeTransaction(db, async () => {
    const preferences = await db.getFirstAsync<Pick<Settings, keyof typeof preferenceFields>>(
      `SELECT ${columns(preferenceFields)} FROM preferences WHERE id=1`,
    );
    const selected = await db.getFirstAsync<Pick<Settings, 'provider' | 'target_language'>>(
      'SELECT provider,target_language FROM translation_settings WHERE id=1',
    );
    const profiles = await db.getAllAsync(
      `SELECT ${columns(profileFields)} FROM translation_profiles ORDER BY provider`,
    );
    const backup = validate({
      format: 'all-reader',
      version: 1,
      articles: await db.getAllAsync(
        `SELECT ${columns(articleFields)} FROM articles ORDER BY rowid`,
      ),
      words: await db.getAllAsync(`SELECT ${columns(wordFields)} FROM words ORDER BY rowid`),
      occurrences: await db.getAllAsync(
        `SELECT ${columns(occurrenceFields)} FROM occurrences ORDER BY rowid`,
      ),
      translations: await db.getAllAsync(
        `SELECT ${columns(translationFields)} FROM occurrence_translations ORDER BY occurrence_id,target_language`,
      ),
      settings: {
        ...preferences,
        ...(selected ?? { provider: null, target_language: t.defaultTarget }),
        profiles,
      },
    });
    json = JSON.stringify(backup);
  });
  return json;
}

const csvFields = [
  'lemma',
  'language',
  'status',
  'surface',
  'sentence',
  'translation',
  'target_language',
  'note',
  'user_note',
  'article_title',
  'article_url',
  'created_at',
] as const;
function csvCell(value: string | number | null) {
  const s = String(value ?? '');
  // Quote every field, including multiline notes. Prefix formula starters
  // even when masked by whitespace or written with full-width characters.
  const prefix = /^(?:[\t\r\n]|[\s\u0000-\u001f]*[=+@＝＋－＠-])/.test(s) ? "'" : '';
  return '"' + prefix + s.replaceAll('"', '""') + '"';
}
export async function exportVocabularyCsv(db: SQLiteDatabase): Promise<string> {
  type Row = Record<(typeof csvFields)[number], string | number | null>;
  const rows =
    await db.getAllAsync<Row>(`SELECT * FROM (SELECT coalesce(w.lemma,o.surface) AS lemma,coalesce(w.language,a.language,'und') AS language,
    coalesce(w.status,'pending') AS status,o.surface,o.sentence,o.translation,o.target_language,
    o.note,o.user_note,a.title AS article_title,a.canonical_url AS article_url,o.created_at
    FROM occurrences o LEFT JOIN words w ON w.id=o.word_id LEFT JOIN articles a ON a.id=o.article_id
    ORDER BY o.created_at,o.rowid)
    UNION ALL SELECT lemma,language,status,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL FROM words w
    WHERE NOT EXISTS (SELECT 1 FROM occurrences o WHERE o.word_id=w.id)`);
  const lines = rows.map((row) => csvFields.map((k) => csvCell(row[k])).join(','));
  return '\uFEFF' + [csvFields.join(','), ...lines].join('\r\n') + '\r\n';
}

// Called only after matching the natural key (URL, lemma or position). An
// unrelated row can still have the same ID in a file from another device.
async function insert(
  db: SQLiteDatabase,
  table: keyof typeof fields,
  row: Record<string, string | number | null> & { id: string },
) {
  const keys = Object.keys(fields[table]);
  const statement = `INSERT INTO ${table}(${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`;
  const parameters = keys.map((k) => row[k]!);
  const added = await db.runAsync(statement + ' ON CONFLICT(id) DO NOTHING', ...parameters);
  if (added.changes) return row.id;
  const id = randomUUID();
  parameters[keys.indexOf('id')] = id;
  await db.runAsync(statement, ...parameters);
  return id;
}

type LocalArticle = Pick<Article, 'id' | 'plain_text'>;
async function mergeArticles(db: SQLiteDatabase, articles: Article[]) {
  const matched = new Map<string, LocalArticle>();
  for (const article of articles) {
    const existing = article.canonical_url
      ? await db.getFirstAsync<LocalArticle>(
          'SELECT id,plain_text FROM articles WHERE canonical_url=?',
          article.canonical_url,
        )
      : await db.getFirstAsync<LocalArticle>(
          'SELECT id,plain_text FROM articles WHERE canonical_url IS NULL AND plain_text=? ORDER BY id=? DESC,rowid LIMIT 1',
          article.plain_text,
          article.id,
        );
    matched.set(
      article.id,
      existing ?? { id: await insert(db, 'articles', article), plain_text: article.plain_text },
    );
  }
  return matched;
}

async function mergeWords(db: SQLiteDatabase, backup: Backup) {
  const matched = new Map<string, string>();
  for (const word of backup.words) {
    const existing = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM words WHERE lemma=? AND language=?',
      word.lemma,
      word.language,
    );
    matched.set(word.id, existing?.id ?? (await insert(db, 'words', word)));
  }
  return matched;
}

function position(row: Occurrence, local: LocalArticle) {
  row.article_id = local.id;
  if (row.start_offset === null) return;
  const { plain_text: text } = local;
  const start = relocate(text, row);
  row.start_offset = start;
  if (start !== null) {
    const end = start + row.surface.length;
    row.before_text = text.slice(Math.max(0, start - 32), start);
    row.after_text = text.slice(end, end + 32);
  }
}

type Match = Pick<
  Occurrence,
  'id' | 'translation' | 'target_language' | 'user_note' | 'article_id' | 'start_offset'
>;
async function mergeAnswer(
  db: SQLiteDatabase,
  local: Match,
  language: string,
  translation: string,
  note: string | null,
) {
  if (local.translation && local.target_language?.toLowerCase() === language.toLowerCase()) return;
  await db.runAsync(
    `INSERT INTO occurrence_translations(occurrence_id,target_language,translation,note) VALUES (?,?,?,?)
    ON CONFLICT(occurrence_id,target_language) DO NOTHING`,
    local.id,
    language,
    translation,
    note,
  );
}

async function mergeOccurrence(db: SQLiteDatabase, row: Occurrence): Promise<Match> {
  // Match a placed mark by position first. A deleted article leaves its
  // occurrences detached, so the same tap may only be identifiable by ID,
  // time and passage. Never link an unrelated row just because IDs match.
  const placed = row.article_id !== null && row.start_offset !== null;
  const select =
    'SELECT id,translation,target_language,user_note,article_id,start_offset FROM occurrences';
  const existing = await db.getFirstAsync<Match>(
    `${select} WHERE article_id IS ? AND start_offset IS ? AND surface=?
       ${placed ? '' : 'AND sentence=? AND before_text=? AND after_text=? AND created_at=?'}
     UNION ALL
     ${select} WHERE id=? AND surface=? AND sentence=? AND created_at=?
       AND (article_id IS NULL OR ? IS NULL OR article_id=?)
     LIMIT 1`,
    row.article_id,
    row.start_offset,
    row.surface,
    ...(placed ? [] : [row.sentence, row.before_text, row.after_text, row.created_at]),
    row.id,
    row.surface,
    row.sentence,
    row.created_at,
    row.article_id,
    row.article_id,
  );
  if (!existing) return { ...row, id: await insert(db, 'occurrences', row) };
  if (placed && (!existing.article_id || existing.start_offset === null)) {
    await db.runAsync(
      'UPDATE occurrences SET article_id=?,start_offset=?,before_text=?,after_text=? WHERE id=?',
      row.article_id,
      row.start_offset,
      row.before_text,
      row.after_text,
      existing.id,
    );
  }
  if (!existing.user_note && row.user_note) {
    await db.runAsync('UPDATE occurrences SET user_note=? WHERE id=?', row.user_note, existing.id);
  }
  if (!existing.translation && row.translation) {
    await db.runAsync(
      `UPDATE occurrences SET word_id=coalesce(word_id,?),translation=?,target_language=?,note=?,error_code=NULL WHERE id=?`,
      row.word_id,
      row.translation,
      row.target_language,
      row.note,
      existing.id,
    );
    return { ...row, id: existing.id };
  }
  if (row.translation && row.target_language) {
    await mergeAnswer(db, existing, row.target_language, row.translation, row.note);
  }
  return existing;
}

async function applySettings(db: SQLiteDatabase, s: Settings, activateCustom: boolean) {
  await db.runAsync(
    'UPDATE preferences SET theme=?,font_size=?,line_spacing=?,font_family=? WHERE id=1',
    s.theme,
    s.font_size,
    s.line_spacing,
    s.font_family,
  );
  // Expo shares one connection with other readers. Keep the active profile
  // from momentarily pointing at a new server during an unconfirmed restore.
  if (!activateCustom && s.profiles.some((p) => p.provider === 'compatible')) {
    await db.runAsync("UPDATE translation_settings SET provider=NULL WHERE provider='compatible'");
  }
  for (const profile of s.profiles) {
    await db.runAsync(
      `INSERT INTO translation_profiles(provider,model,endpoint) VALUES (?,?,?)
      ON CONFLICT(provider) DO UPDATE SET model=excluded.model, endpoint=excluded.endpoint`,
      profile.provider,
      profile.model,
      profile.endpoint,
    );
  }
  const provider = s.provider === 'compatible' && !activateCustom ? null : s.provider;
  await db.runAsync(
    `INSERT INTO translation_settings(id,provider,target_language) VALUES (1,?,?)
    ON CONFLICT(id) DO UPDATE SET provider=excluded.provider,target_language=excluded.target_language`,
    provider,
    s.target_language,
  );
}

export async function mergeBackup(
  db: SQLiteDatabase,
  backup: Backup,
  options: { activateCustom?: boolean } = {},
): Promise<void> {
  // Recheck even if a caller modified the preview. Validation also copies
  // the rows, so mapping foreign keys cannot change the confirmed preview.
  const data = validate(backup);
  const activateCustom = options.activateCustom === true;
  await writeTransaction(db, async () => {
    const articles = await mergeArticles(db, data.articles);
    const words = await mergeWords(db, data);
    const occurrences = new Map<string, Match>();
    for (const row of data.occurrences) {
      if (row.article_id !== null) position(row, articles.get(row.article_id)!);
      if (row.word_id !== null) row.word_id = words.get(row.word_id)!;
      occurrences.set(row.id, await mergeOccurrence(db, row));
    }
    for (const row of data.translations) {
      await mergeAnswer(
        db,
        occurrences.get(row.occurrence_id)!,
        row.target_language,
        row.translation,
        row.note,
      );
    }
    await applySettings(db, data.settings, activateCustom);
  });
}
