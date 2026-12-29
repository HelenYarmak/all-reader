export type ArticleBody = {
  title: string;
  author: string | null;
  language: string | null;
  published: string | null;
  html: string;
  plainText: string;
  images: string[];
};

function escape(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function pastedArticle(raw: string, label: string): ArticleBody | null {
  const plainText = raw.replace(/\r\n?/g, '\n').replaceAll('\0', '').trim();
  if (!plainText || plainText.length > 600000) return null;
  const title = label.trim().slice(0, 500) || plainText.split('\n')[0]!.slice(0, 100);
  return {
    title,
    author: null,
    language: null,
    published: null,
    plainText,
    images: [],
    html: plainText
      .split(/\n/)
      .map((line) => '<p>' + escape(line) + '</p>')
      .join('\n'),
  };
}

export function jsonMessage(data: string, max: number): Record<string, unknown> | null {
  if (typeof data !== 'string' || data.length > max) return null;
  try {
    const value: unknown = JSON.parse(data);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function snapshotMessage(data: string) {
  const msg = jsonMessage(data, 5500000);
  if (msg?.kind === 'blocked') return { kind: 'blocked' } as const;
  if (
    msg?.kind !== 'snapshot' ||
    typeof msg.url !== 'string' ||
    msg.url.length > 4096 ||
    typeof msg.html !== 'string' ||
    !msg.html ||
    msg.html.length > 3500000
  )
    return null;
  return { kind: 'snapshot', html: msg.html, url: msg.url } as const;
}

function field(value: unknown, limit: number): value is string | null {
  return value === null || (typeof value === 'string' && value.length <= limit);
}

export function extractedMessage(data: string): ArticleBody | null {
  const msg = jsonMessage(data, 3300000);
  if (!msg || msg.kind !== 'article') return null;
  const { title, author, published, language, html, plainText, images } = msg;
  if (
    !field(title, 500) ||
    !title ||
    !field(author, 250) ||
    !field(published, 80) ||
    !field(language, 35) ||
    !field(html, 1100000) ||
    !html ||
    !field(plainText, 600000) ||
    !plainText?.trim() ||
    !Array.isArray(images) ||
    images.length > 24 ||
    !images.every((x) => typeof x === 'string' && x.length <= 4096)
  )
    return null;
  return { title, author, published, language, html, plainText, images };
}
