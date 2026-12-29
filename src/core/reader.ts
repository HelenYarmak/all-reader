import { readingTime, type Article, type readArticle } from './db/articles';
import { articleUrl } from './extractor/links';
import { jsonMessage } from './extractor/content';
import { literal, offlineDocument } from './extractor/offline';
import { t } from '@/i18n';
import web from '@/web-sources.json';
import type { palettes } from '@/ui/theme';

export type Saved = Awaited<ReturnType<typeof readArticle>>;
export type Tap = { start: number; surface: string; sentence: string; link: string | null };
export type ReaderEvent =
  | ({ kind: 'tap' } & Tap)
  | { kind: 'ready' }
  | { kind: 'invalidSelection' }
  | { kind: 'bar'; show: boolean; progress: number }
  | { kind: 'position'; offset: number; progress: number };
export function readerMessage(data: string, article: Article): ReaderEvent | null {
  const msg = jsonMessage(data, 12000);
  if (!msg) return null;
  const { kind, start, surface, sentence, link, progress, offset, show } = msg;
  if (kind === 'invalidSelection') return { kind };
  if (kind === 'ready' && msg.length === article.plain_text.length) return { kind };
  if (
    kind === 'tap' &&
    typeof start === 'number' &&
    Number.isInteger(start) &&
    start >= 0 &&
    typeof surface === 'string' &&
    surface.length > 0 &&
    surface.length <= 160 &&
    surface === surface.trim() &&
    article.plain_text.startsWith(surface, start) &&
    typeof sentence === 'string' &&
    sentence.length <= 1000 &&
    !/[\r\n\u2028\u2029]/.test(sentence) &&
    sentence.includes(surface) &&
    (link === null || typeof link === 'string')
  ) {
    // Never trust a WebView-supplied context unless it encloses this exact
    // occurrence in the stored text (the same phrase can occur many times).
    if (surface === article.plain_text.trim()) return { kind: 'invalidSelection' };
    const from = article.plain_text.lastIndexOf(sentence, start);
    if (from < 0 || from + sentence.length < start + surface.length) return null;
    return { kind, start, surface, sentence, link: link ? articleUrl(link, false) : null };
  }
  if (typeof progress !== 'number' || !(progress >= 0 && progress <= 1)) return null;
  if (kind === 'bar' && typeof show === 'boolean') return { kind, show, progress };
  if (
    kind === 'position' &&
    typeof offset === 'number' &&
    Number.isSafeInteger(offset) &&
    offset >= 0 &&
    offset <= 50000000
  )
    return { kind, progress, offset };
  return null;
}
export function domain(url: string | null) {
  return url && articleUrl(url, false) ? new URL(url).hostname.replace(/^www\./, '') : t.pasted;
}
export function timeLabel(minutes: number) {
  return t.minutes.replace('{n}', String(minutes));
}
export function readerDocument(
  { article, marks, typography }: Saved,
  colors: typeof palettes.dark,
  jump?: number,
) {
  const date = article.published_at ? new Date(article.published_at) : null;
  const byline = [
    article.author,
    date && Number.isFinite(date.getTime()) ? date.toLocaleDateString() : null,
    timeLabel(readingTime(article.plain_text)),
  ]
    .filter(Boolean)
    .join(' · ');
  const data = {
    html: article.html,
    plainText: article.plain_text,
    language: article.language,
    title: article.title,
    domain: domain(article.canonical_url),
    byline,
    style: typography,
    colors,
    marks: marks.map(({ start_offset, surface }) => ({ start: start_offset, surface })),
    jump,
    offset: article.reading_offset,
  };
  return offlineDocument(
    [web.purify, web.reader, 'startReader(' + literal(data) + ');'].join('\n;\n'),
    web.css,
  );
}
