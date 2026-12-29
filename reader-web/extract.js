// This function runs only in an isolated document with a network-denying CSP.
/* exported extractArticle */
/* global Readability, DOMPurify */
function extractArticle(html, url) {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  parsed
    .querySelectorAll('base,meta[http-equiv],link,iframe,object,embed,style,svg,template,form')
    .forEach((el) => el.remove());
  const base = parsed.createElement('base');
  base.href = url;
  parsed.head.prepend(base);
  const meta = (key) =>
    parsed.querySelector('meta[property="' + key + '"],meta[name="' + key + '"]')?.content;
  function absolute(value) {
    if (!value) return null;
    try {
      const link = new URL(value, url);
      return /^https?:$/.test(link.protocol) &&
        !link.username &&
        !link.password &&
        link.href.length <= 4096
        ? link.href
        : null;
    } catch {
      return null;
    }
  }
  for (const image of parsed.querySelectorAll('img')) {
    const source = image.closest('picture')?.querySelector('source[srcset],source[data-srcset]');
    const set =
      image.getAttribute('data-srcset') ||
      image.srcset ||
      source?.getAttribute('data-srcset') ||
      source?.getAttribute('srcset') ||
      '';
    const choices = set
      .split(',')
      .map((s) => s.trim().split(/\s+/))
      .filter(([s]) => absolute(s));
    const choice = choices.find(([, w]) => parseInt(w, 10) >= 700) || choices[choices.length - 1];
    const src =
      absolute(image.getAttribute('data-src')) ||
      absolute(image.getAttribute('data-original')) ||
      absolute(image.getAttribute('data-lazy-src')) ||
      absolute(choice?.[0]) ||
      absolute(image.getAttribute('src'));
    if (src) image.setAttribute('src', src);
    image.removeAttribute('srcset');
    image.removeAttribute('loading');
  }
  const main = absolute(meta('og:image') || meta('twitter:image'));
  const article = new Readability(parsed.cloneNode(true), {
    maxElemsToParse: 40000,
    charThreshold: 120,
  }).parse();
  if (!article?.content) throw new Error('Empty article');
  const root = DOMPurify.sanitize(article.content, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: [
      'article',
      'section',
      'div',
      'header',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'p',
      'span',
      'a',
      'em',
      'strong',
      'i',
      'b',
      's',
      'u',
      'sub',
      'sup',
      'small',
      'br',
      'hr',
      'ul',
      'ol',
      'li',
      'pre',
      'code',
      'blockquote',
      'figure',
      'figcaption',
      'img',
      'table',
      'thead',
      'tbody',
      'tfoot',
      'tr',
      'th',
      'td',
      'caption',
      'dl',
      'dt',
      'dd',
      'time',
      'cite',
      'ruby',
      'rt',
    ],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'colspan', 'rowspan', 'dir', 'lang'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
  const clean = document.createElement('article');
  clean.append(root);
  const images = [];
  for (const el of clean.querySelectorAll('[href]')) {
    const link = absolute(el.getAttribute('href'));
    if (link && el.localName === 'a') el.setAttribute('href', link);
    else el.removeAttribute('href');
  }
  clean.querySelectorAll('[src]:not(img)').forEach((el) => el.removeAttribute('src'));
  if (main && !clean.querySelector('img[src]')) {
    const image = document.createElement('img');
    image.setAttribute('src', main);
    clean.prepend(image);
  }
  for (const el of clean.querySelectorAll('img')) {
    const link = absolute(el.getAttribute('src'));
    el.removeAttribute('src');
    if (!link || images.length >= 24) {
      el.remove();
      continue;
    }
    if (!images.includes(link)) images.push(link);
    el.setAttribute('data-image', String(images.indexOf(link)));
  }
  // Serialize explicit boundaries so offsets survive a new WebView and
  // adjacent paragraphs cannot fuse into a single word.
  clean
    .querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,td,th,div,br,figcaption')
    .forEach((el) => el.after('\n'));
  const plainText = clean.textContent;
  if (plainText.trim().length < 80 || plainText.length > 600000 || clean.innerHTML.length > 1100000)
    throw new Error('Unsupported article length');
  const field = (s, max) => s?.trim().slice(0, max) || null;
  return {
    kind: 'article',
    title: field(article.title || parsed.title, 500) || new URL(url).hostname,
    author: field(article.byline || meta('author'), 250),
    published: field(
      article.publishedTime ||
        meta('article:published_time') ||
        parsed.querySelector('time[datetime]')?.dateTime,
      80,
    ),
    language: field(article.lang || parsed.documentElement.lang, 35),
    html: clean.innerHTML,
    plainText,
    images,
  };
}
