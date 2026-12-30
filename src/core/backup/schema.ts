import { defaults } from '@/core/ai/providers';
import { normalizeSettings } from '@/core/ai/settings';
import { folders } from '@/core/db/queries';
import { articleUrl } from '@/core/extractor/links';

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid All Reader backup');
}

type Reader<T> = (value: unknown) => T;

// Explicit fields serve both as the export allowlist and as decoders. Build
// fresh rows so untrusted properties never reach SQLite or provider settings.
function record<S extends Record<string, Reader<unknown>>>(fields: S) {
  const keys = Object.keys(fields);
  return (value: unknown) => {
    check(value && typeof value === 'object' && !Array.isArray(value));
    check(Object.keys(value).length === keys.length);
    const row: Record<string, unknown> = {};
    for (const key of keys) {
      check(Object.prototype.hasOwnProperty.call(value, key));
      row[key] = fields[key]!((value as Record<string, unknown>)[key]);
    }
    return row as { [K in keyof S]: ReturnType<S[K]> };
  };
}

function list<T>(read: Reader<T>) {
  return (value: unknown) => {
    check(Array.isArray(value));
    return value.map(read);
  };
}
function nullable<T>(read: Reader<T>) {
  return (value: unknown) => (value === null ? null : read(value));
}
function choice<const T extends string | number>(...items: T[]) {
  return (value: unknown) => {
    check(items.includes(value as T));
    return value as T;
  };
}
function text(max: number, blank = false) {
  return (value: unknown) => {
    check(
      typeof value === 'string' &&
        value.length <= max &&
        !value.includes('\0') &&
        (blank || value.trim()),
    );
    return value;
  };
}
function count(max: number, min = 0) {
  return (value: unknown) => {
    check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max);
    return value;
  };
}
function id(value: unknown) {
  check(typeof value === 'string' && /^[a-z0-9_-]{1,128}$/i.test(value));
  return value;
}
const timestamp = count(8640000000000000);
const provider = choice('openai', 'anthropic', 'compatible');
const target = (value: unknown) =>
  normalizeSettings({
    provider: 'openai',
    ...defaults.openai,
    target: text(60)(value),
  }).target;

export const articleFields = {
  id,
  canonical_url: nullable((value: unknown) => {
    const url = articleUrl(value);
    check(url && url.length <= 4096);
    return url;
  }),
  title: text(500),
  author: nullable(text(250)),
  published_at: nullable(text(80)),
  language: nullable(text(35)),
  // The reader sanitizes again under its network-denying CSP. Backups carry
  // numeric image placeholders only. Pasted HTML can expand a lot when escaped.
  html: (value: unknown) => {
    const html = text(8 * 600000 + 7)(value);
    check(!/<(?:script|iframe|object|embed)\b|<img\b[^<>]*\ssrc(?:set)?\s*=/i.test(html));
    return html;
  },
  plain_text: text(600000),
  saved_at: timestamp,
  folder: choice(...folders),
  progress: (value: unknown) => {
    check(typeof value === 'number' && value >= 0 && value <= 1);
    return value;
  },
  reading_offset: count(50000000),
  last_read_at: nullable(timestamp),
  minutes: count(600000, 1),
};

export const wordFields = {
  id,
  lemma: text(320),
  language: text(35),
  status: choice('new', 'learning', 'known'),
};

const answer = { target_language: target, translation: text(500), note: nullable(text(360)) };
export const occurrenceFields = {
  id,
  article_id: nullable(id),
  word_id: nullable(id),
  surface: text(160),
  sentence: text(1000),
  start_offset: nullable(count(600000)),
  before_text: text(32, true),
  after_text: text(32, true),
  translation: nullable(answer.translation),
  target_language: nullable(target),
  note: answer.note,
  user_note: nullable(text(1000)),
  error_code: nullable(
    choice(
      'key',
      'credit',
      'rate',
      'offline',
      'timeout',
      'malformed',
      'config',
      'service',
      'storage',
    ),
  ),
  created_at: timestamp,
};
export const translationFields = { occurrence_id: id, ...answer };
export const profileFields = { provider, model: text(150), endpoint: text(480) };
export const preferenceFields = {
  theme: choice('light', 'dark'),
  font_size: count(33, 15),
  line_spacing: choice(1.4, 1.65, 1.9),
  font_family: choice('serif', 'sans-serif'),
};

const decode = record({
  format: choice('all-reader'),
  version: choice(1),
  articles: list(record(articleFields)),
  words: list(record(wordFields)),
  occurrences: list(record(occurrenceFields)),
  translations: list(record(translationFields)),
  settings: record({
    ...preferenceFields,
    provider: nullable(provider),
    target_language: target,
    profiles: list(record(profileFields)),
  }),
});
export type Backup = ReturnType<typeof decode>;

function unique<T>(items: T[], key: (item: T) => string) {
  const keys = new Set(items.map(key));
  check(keys.size === items.length);
  return keys;
}
export function validate(data: unknown): Backup {
  const backup = decode(data);
  const { articles, words, occurrences, translations, settings } = backup;
  const articleIds = unique(articles, (item) => item.id);
  const wordIds = unique(words, (item) => item.id);
  const occurrenceIds = unique(occurrences, (item) => item.id);
  unique(translations, (item) =>
    JSON.stringify([item.occurrence_id, item.target_language.toLowerCase()]),
  );
  for (const row of occurrences) {
    check(row.article_id === null || articleIds.has(row.article_id));
    check(row.word_id === null || wordIds.has(row.word_id));
    check(row.sentence.includes(row.surface));
  }
  for (const row of translations) check(occurrenceIds.has(row.occurrence_id));
  const profiles = unique(settings.profiles, (item) => item.provider);
  check(settings.provider === null || profiles.has(settings.provider));
  for (const profile of settings.profiles) {
    const normalized = normalizeSettings({ ...profile, target: settings.target_language });
    profile.model = normalized.model;
    profile.endpoint = normalized.endpoint;
  }
  return backup;
}
