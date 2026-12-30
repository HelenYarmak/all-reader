import type { SQLiteDatabase } from 'expo-sqlite';
import { writeTransaction, type Occurrence } from './articles';

export const statuses = ['new', 'learning', 'known'] as const;
export type Status = (typeof statuses)[number];
export type Filters = { query: string; language?: string; status?: Status | 'pending' };

type Answer = Pick<Occurrence, 'translation' | 'target_language' | 'note'>;
type Context = Pick<
  Occurrence,
  'id' | 'sentence' | 'surface' | 'user_note' | 'article_id' | 'start_offset'
> & {
  article_title: string | null;
};
type Row =
  | { id: null; word_id: string; lemma: string; status: Status; language: string }
  | (Context &
      Answer &
      Pick<Occurrence, 'word_id' | 'lemma' | 'status'> & {
        language: string;
        other_language: string | null;
        other_translation: string | null;
        other_note: string | null;
      });
export type Passage = Context & {
  answers: Answer[];
  search: string;
};
export type VocabularyWord = {
  key: string;
  id: string | null;
  lemma: string;
  language: string;
  status: Status | null;
  passages: Passage[];
};

// SQLite's built-in NOCASE only folds ASCII. Normalize once when loading
// passages, keeping diacritics on non-Latin letters such as й and ї.
function fold(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/([a-z])[\u0300-\u036f]+/g, '$1')
    .normalize('NFC');
}

export async function readVocabulary(db: SQLiteDatabase) {
  // One snapshot includes detached passages and translations saved before a
  // language switch. Restrict the projection to vocabulary data, never article HTML.
  const rows = await db.getAllAsync<Row>(`
    WITH entries AS (
      SELECT id AS passage_id, word_id FROM occurrences
      UNION ALL
      SELECT NULL, w.id FROM words w
        WHERE NOT EXISTS (SELECT 1 FROM occurrences o WHERE o.word_id=w.id)
    )
    SELECT o.id, e.word_id, o.surface, o.sentence, o.user_note, o.translation,
           o.target_language, o.note, o.article_id, o.start_offset,
           a.title AS article_title, w.lemma, w.status,
           coalesce(w.language, a.language, 'und') AS language,
           h.target_language AS other_language, h.translation AS other_translation,
           h.note AS other_note
      FROM entries e
      LEFT JOIN occurrences o ON o.id=e.passage_id
      LEFT JOIN words w ON w.id=e.word_id
      LEFT JOIN articles a ON a.id=o.article_id
      LEFT JOIN occurrence_translations h ON h.occurrence_id=o.id
      ORDER BY o.created_at DESC, o.rowid DESC, h.target_language
  `);
  const words = new Map<string, VocabularyWord>();
  for (const row of rows) {
    // Before translation there is no lemma, even for identical spellings.
    const key = row.word_id ? 'word:' + row.word_id : 'pending:' + row.id;
    let word = words.get(key);
    if (!word) {
      word = {
        key,
        id: row.word_id,
        lemma: row.id === null ? row.lemma : (row.lemma ?? row.surface),
        language: row.language.trim().toLowerCase().replaceAll('_', '-') || 'und',
        status: row.status,
        passages: [],
      };
      words.set(key, word);
    }
    // A backup may contain a word without a passage.
    if (row.id === null) continue;
    let passage = word.passages[word.passages.length - 1];
    if (!passage || passage.id !== row.id) {
      const {
        id,
        surface,
        sentence,
        user_note,
        article_id,
        start_offset,
        article_title,
        translation,
        target_language,
        note,
      } = row;
      passage = {
        id,
        surface,
        sentence,
        user_note,
        article_id,
        start_offset,
        article_title,
        answers: translation ? [{ translation, target_language, note }] : [],
        search: fold([surface, sentence, user_note, article_title, translation, note].join('\n')),
      };
      word.passages.push(passage);
    }
    if (row.other_translation) {
      passage.answers.push({
        translation: row.other_translation,
        target_language: row.other_language,
        note: row.other_note,
      });
      passage.search += '\n' + fold([row.other_translation, row.other_note].join('\n'));
    }
  }
  return Array.from(words.values());
}

export function searchVocabulary(words: VocabularyWord[], filters: Filters) {
  const query = fold(filters.query.trim());
  return words.flatMap((word) => {
    if (filters.language && filters.language !== word.language) return [];
    if (filters.status && filters.status !== (word.status ?? 'pending')) return [];
    const matchesWord = !query || fold(word.lemma).includes(query);
    const passage = matchesWord
      ? word.passages[0]
      : word.passages.find((p) => p.search.includes(query));
    if (!matchesWord && !passage) return [];
    // Show the matching translation, even when it came from an older lookup.
    const answer =
      (query && passage && passage.answers.length > 1
        ? passage.answers.find((a) => fold([a.translation, a.note].join('\n')).includes(query))
        : undefined) ?? passage?.answers[0];
    return [{ word, passage, answer }];
  });
}

export function changeWordStatus(db: SQLiteDatabase, id: string, status: Status) {
  return writeTransaction(db, async () => {
    const result = await db.runAsync('UPDATE words SET status=? WHERE id=?', status, id);
    if (result.changes !== 1) throw new Error('Missing word');
  });
}
