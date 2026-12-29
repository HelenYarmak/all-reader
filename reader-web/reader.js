/* exported startReader */
/* global DOMPurify */
// All offsets count UTF-16 code units, as in DOM ranges and String.slice.
function segmentAt(text, index, language, granularity) {
  if (typeof Intl.Segmenter !== 'function') return null;
  try {
    return new Intl.Segmenter(language || undefined, { granularity })
      .segment(text)
      .containing(index);
  } catch {
    return null;
  }
}
function wordAt(text, index, language) {
  if (index < 0 || index >= text.length) return null;
  if (/[\uDC00-\uDFFF]/.test(text[index])) index--;
  const letter = /[\p{Letter}\p{Mark}\p{Number}]/u;
  const hit = String.fromCodePoint(text.codePointAt(index));
  if (!letter.test(hit)) return null;
  // Limit segmentation to a slice of this paragraph even on very long pages.
  const left = Math.max(0, index - 1200, text.lastIndexOf('\n', index) + 1);
  const line = text.slice(left, index + 1200).split('\n')[0];
  const at = index - left;
  const piece = segmentAt(line, at, language, 'word');
  const unspaced =
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  let first, last;
  if (unspaced.test(hit)) {
    first = piece?.isWordLike ? piece.index : at;
    last = first + (piece?.isWordLike ? piece.segment.length : hit.length);
  } else {
    // Preserve joined words even when Segmenter splits them at a hyphen.
    const part = /[\p{Letter}\p{Mark}\p{Number}]+(?:['’ʼ‐‑-][\p{Letter}\p{Mark}\p{Number}]+)*/gu;
    for (const match of line.matchAll(part)) {
      if (match.index <= at && match.index + match[0].length > at) {
        first = match.index;
        last = first + match[0].length;
        break;
      }
    }
    if (
      piece?.isWordLike &&
      (unspaced.test(line.slice(first, last)) ||
        (piece.index === first && piece.index + piece.segment.length === last))
    ) {
      first = piece.index;
      last = first + piece.segment.length;
    }
  }
  if (first === undefined || last - first > 160) return null;
  const surface = line.slice(first, last);
  let sentence = segmentAt(line, at, language, 'sentence')?.segment;
  if (!sentence || !sentence.includes(surface)) {
    const end = /[.!?。！？؟]+["”’)]*(?:\s+|$)|[。！？؟]/gu;
    let from = 0,
      to = line.length;
    for (const match of line.matchAll(end)) {
      if (match.index >= last) {
        to = match.index + match[0].length;
        break;
      }
      if (match.index < first) from = match.index + match[0].length;
    }
    sentence = line.slice(from, to);
  }
  if (sentence.length > 1000) sentence = line.slice(Math.max(0, first - 380), last + 380);
  return { start: left + first, surface, sentence: sentence.trim() };
}

// The native side invokes this once, in the standalone offline document.
function startReader(data) {
  const post = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
  const element = (tag, parent, label) => {
    const el = document.createElement(tag);
    parent.append(el);
    if (label) el.textContent = label;
    return el;
  };
  const page = document.documentElement;
  const main = element('main', document.body);
  const header = element('header', main);
  element('div', header, data.domain);
  element('h1', header, data.title);
  element('div', header, data.byline);
  const root = element('article', main);
  if (data.language) root.lang = data.language;
  root.dir = 'auto';
  root.append(
    DOMPurify.sanitize(data.html, {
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
      ALLOWED_ATTR: ['href', 'alt', 'data-image', 'colspan', 'rowspan', 'dir', 'lang'],
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
    }),
  );
  // A second HTML parse may repair malformed markup differently on another
  // WebView version. Keep the saved offsets usable even in that case.
  if (root.textContent !== data.plainText) {
    root.textContent = data.plainText;
    root.style.whiteSpace = 'pre-wrap';
  }
  const text = root.textContent;
  function nodes() {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const items = [];
    let offset = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      items.push({ node, offset });
      offset += node.length;
    }
    return items;
  }
  function underline(marks) {
    const items = nodes();
    // Work backwards so splitting a node never shifts earlier offsets.
    let i = items.length - 1;
    for (let m = marks.length - 1; m >= 0; m--) {
      const { start, surface } = marks[m];
      if (!text.startsWith(surface, start)) continue;
      const end = start + surface.length;
      while (i >= 0 && items[i].offset >= end) i--;
      for (let j = i; j >= 0; j--) {
        const { node, offset } = items[j];
        if (offset + node.length <= start) break;
        if (!node.length || node.parentElement.closest('mark')) continue;
        const range = document.createRange();
        range.setStart(node, Math.max(0, start - offset));
        range.setEnd(node, Math.min(node.length, end - offset));
        const mark = document.createElement('mark');
        mark.dataset.start = String(start);
        range.surroundContents(mark);
      }
    }
  }
  underline(data.marks);
  window.readerStyle = (style, colors) => {
    for (const [key, value] of Object.entries(colors)) page.style.setProperty('--' + key, value);
    page.style.fontSize = style.font_size + 'px';
    root.style.lineHeight = String(style.line_spacing);
    root.style.fontFamily =
      style.font_family === 'serif' ? 'Georgia, serif' : 'system-ui, sans-serif';
  };
  window.readerStyle(data.style, data.colors);
  function focusWord(start, force) {
    const el = root.querySelector('mark[data-start="' + start + '"]');
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (force || rect.top < 60 || rect.bottom > innerHeight - 35)
      el.scrollIntoView({ block: 'center' });
  }
  window.revealWord = focusWord;
  let lastY = 0;
  const progress = () =>
    Math.min(1, Math.max(0, scrollY / Math.max(1, page.scrollHeight - innerHeight)));
  function save() {
    const offset = Math.max(0, Math.round(scrollY));
    post({ kind: 'position', offset, progress: progress() });
  }
  let timer;
  function scrolled() {
    clearTimeout(timer);
    timer = setTimeout(save, 180);
    if (Math.abs(scrollY - lastY) > 32 || scrollY < 10) {
      post({ kind: 'bar', show: scrollY < lastY || scrollY < 10, progress: progress() });
      lastY = scrollY;
    }
  }
  const restore = () => {
    if (data.jump != null) focusWord(data.jump, true);
    else if (data.offset > 0) window.scrollTo(0, data.offset);
  };
  let interacted = false;
  window.readerImage = (id, source) => {
    for (const img of root.querySelectorAll('img[data-image="' + id + '"]')) {
      img.onload = () => {
        if (!interacted) restore();
      };
      img.src = source;
    }
  };
  root.addEventListener('click', (e) => e.preventDefault());
  function point(x, y) {
    const pos = document.caretPositionFromPoint?.(x, y);
    const caret = pos ? null : document.caretRangeFromPoint?.(x, y);
    const node = pos?.offsetNode ?? caret?.startContainer;
    const at = pos?.offset ?? caret?.startOffset;
    if (!node || node.nodeType !== 3 || !root.contains(node)) return;
    const range = document.createRange();
    for (let i of [at, at - 1]) {
      if (i < 0 || i >= node.length) continue;
      if (/[\uDC00-\uDFFF]/.test(node.data[i])) i--;
      range.setStart(node, i);
      range.setEnd(node, i + (node.data.codePointAt(i) > 65535 ? 2 : 1));
      if (
        !Array.from(range.getClientRects()).some(
          (r) => x >= r.left && x < r.right && y >= r.top && y <= r.bottom,
        )
      )
        continue;
      range.setStart(root, 0);
      range.setEnd(node, i);
      const word = wordAt(text, range.toString().length, data.language);
      if (!word) return;
      const link = node.parentElement.closest('a')?.getAttribute('href') || null;
      underline([word]);
      post({ kind: 'tap', ...word, link });
      return;
    }
  }
  let start;
  const cancel = () => {
    start = null;
  };
  document.addEventListener(
    'touchstart',
    (e) => {
      interacted = true;
      const t = e.touches[0];
      start =
        e.touches.length === 1 && root.contains(e.target) && !e.target.closest('img')
          ? { x: t.clientX, y: t.clientY, scroll: scrollY, time: Date.now() }
          : null;
    },
    { passive: true },
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      const t = e.touches[0];
      if (start && (!t || Math.hypot(start.x - t.clientX, start.y - t.clientY) > 9)) cancel();
    },
    { passive: true },
  );
  document.addEventListener('touchcancel', cancel);
  document.addEventListener(
    'touchend',
    (e) => {
      const t = e.changedTouches[0];
      const touch = start;
      cancel();
      if (
        !touch ||
        !t ||
        Date.now() - touch.time > 420 ||
        !window.getSelection()?.isCollapsed ||
        Math.abs(scrollY - touch.scroll) > 3 ||
        Math.hypot(touch.x - t.clientX, touch.y - t.clientY) > 9
      )
        return;
      point(t.clientX, t.clientY);
    },
    { passive: true },
  );
  requestAnimationFrame(() => {
    restore();
    lastY = scrollY;
    window.addEventListener('scroll', scrolled, { passive: true });
    post({ kind: 'ready', length: text.length });
  });
}
