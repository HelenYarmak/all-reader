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
  return contextFor(text, left + first, line.slice(first, last), language);
}

// Use identical context rules for holds and system selections. Only a short
// window from this paragraph is inspected, even for an article-sized DOM.
function contextFor(text, start, surface, language) {
  const prior = text
    .slice(Math.max(0, start - 1000), start)
    .split(/[\r\n\u2028\u2029]/)
    .pop();
  const after = text
    .slice(start + surface.length, start + surface.length + 1000)
    .split(/[\r\n\u2028\u2029]/)[0];
  const line = prior + surface + after;
  const first = prior.length;
  const last = first + surface.length;
  const part = segmentAt(line, first, language, 'sentence');
  let sentence;
  if (part) {
    // When the user selects across a sentence boundary, don't expand further.
    sentence = part.index + part.segment.length < last ? surface : part.segment;
  } else {
    const end = /[.!?。！？؟]+["”’)]*(?:\s+|$)|[。！？؟]/gu;
    let from = 0;
    for (const match of line.matchAll(end)) {
      const to = match.index + match[0].length;
      if (to <= first) {
        from = to;
      } else {
        sentence = to < last ? surface : line.slice(from, to);
        break;
      }
    }
    sentence ??= line.slice(from);
  }
  if (sentence.length > 1000) sentence = line.slice(Math.max(0, first - 380), last + 380);
  return { start, surface, sentence: sentence.trim() };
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
  // A real href can invoke a native link preview instead of text selection.
  // Keep the destination for the word card and let the WebView select the text.
  const links = new WeakMap();
  for (const a of root.querySelectorAll('a[href]')) {
    links.set(a, a.getAttribute('href'));
    a.removeAttribute('href');
  }
  const linkFor = (el) => links.get(el.closest('a')) || null;
  const text = root.textContent;
  const fullText = text.trim();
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
  // A word and a phrase can share the same starting character. Keep the
  // occurrences independent, and paint only the union of their underlines.
  const keyOf = (start, surface) => start + ':' + surface.length;
  const marks = new Map();
  function paint(spans) {
    if (!spans.length) return;
    const items = nodes();
    // Work backwards so splitting a node never shifts earlier offsets.
    let i = items.length - 1;
    for (let m = spans.length - 1; m >= 0; m--) {
      const { start, end } = spans[m];
      while (i >= 0 && items[i].offset >= end) i--;
      for (let j = i; j >= 0; j--) {
        const { node, offset } = items[j];
        if (offset + node.length <= start) break;
        if (!node.length) continue;
        const range = document.createRange();
        range.setStart(node, Math.max(0, start - offset));
        range.setEnd(node, Math.min(node.length, end - offset));
        const mark = document.createElement('mark');
        mark.dataset.start = String(start);
        range.surroundContents(mark);
      }
    }
  }
  function repaint() {
    for (const el of root.querySelectorAll('mark')) el.replaceWith(...el.childNodes);
    root.normalize();
    // Split partially overlapping spans at each start so every saved offset
    // remains addressable for revealWord, including after a restart.
    const spans = [];
    for (const { start, surface } of [...marks.values()].sort((a, b) => a.start - b.start)) {
      const prev = spans[spans.length - 1];
      let end = start + surface.length;
      if (prev && prev.end > start) {
        end = Math.max(end, prev.end);
        if (prev.start === start) spans.pop();
        else prev.end = start;
      }
      spans.push({ start, end });
    }
    paint(spans);
  }
  for (const { start, surface } of data.marks) {
    if (surface && text.startsWith(surface, start))
      marks.set(keyOf(start, surface), { start, surface });
  }
  repaint();
  // Wrapping text nodes during a native long press invalidates the selection
  // handles. Keep the lookup immediate and draw when the selection is gone.
  let touching = false;
  let pendingPaint, pendingFocus;
  function flushPaint() {
    if (touching) return;
    const selection = window.getSelection();
    if (!selection?.isCollapsed) {
      // The card shrinks the viewport. Keep the selected word above it without
      // replacing text nodes or disturbing the native selection handles.
      if (pendingFocus != null && selection?.rangeCount === 1) {
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect?.();
        if (rect && root.contains(range.commonAncestorContainer)) {
          if (rect.bottom > innerHeight - 35) window.scrollBy(0, rect.bottom - innerHeight / 2);
          else if (rect.top < 60) window.scrollBy(0, rect.top - innerHeight / 2);
        }
      }
      return;
    }
    pendingPaint?.();
    pendingPaint = null;
    if (pendingFocus != null) {
      focusWord(pendingFocus);
      pendingFocus = null;
    }
  }
  function draw(span) {
    pendingPaint = pendingPaint || !span ? repaint : () => paint([span]);
    flushPaint();
  }
  window.removeMark = (start, surface) => {
    const key = keyOf(start, surface);
    if (marks.get(key)?.surface === surface) {
      marks.delete(key);
      draw();
    }
  };
  function lookup(tap, link) {
    const { start, surface } = tap;
    if (surface === fullText) return post({ kind: 'invalidSelection' });
    const key = keyOf(start, surface);
    if (!marks.has(key)) {
      const end = start + surface.length;
      const overlaps = [...marks.values()].some(
        (mark) => mark.start < end && mark.start + mark.surface.length > start,
      );
      marks.set(key, { start, surface });
      draw(overlaps ? null : { start, end });
    }
    resetScrollTracking();
    post({ kind: 'tap', ...tap, link });
  }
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
  window.revealWord = (start) => {
    pendingFocus = start;
    flushPaint();
  };
  // Track actual travel since the most recent turn. A few pixels of finger
  // jitter or a rubber-band bounce must not reverse the toolbar state.
  let controlsVisible = true;
  let turningPoint = 0;
  let lastReported = 0;
  let timer, pendingPosition, savedPosition;
  function position() {
    const limit = Math.max(0, page.scrollHeight - innerHeight);
    const y = Math.max(0, Math.min(scrollY, limit));
    // scrollHeight uses whole pixels, but a WebView can stop a fraction
    // short of that value. Keep the unrounded y for tracking direction.
    const end = y > 0 && limit - y < 1;
    const offset = end ? limit : Math.round(y);
    const progress = end ? 1 : limit ? y / limit : 0;
    return { y, offset, progress };
  }
  function resetScrollTracking() {
    controlsVisible = true;
    turningPoint = lastReported = position().y;
  }
  function save() {
    if (!pendingPosition) return;
    clearTimeout(timer);
    const { offset, progress } = pendingPosition;
    pendingPosition = null;
    if (savedPosition?.offset === offset && savedPosition.progress === progress) return;
    savedPosition = { offset, progress };
    post({ kind: 'position', offset, progress });
  }
  function scrolled() {
    // Capture before the WebView can be resized or hidden. The debounce
    // also covers older systems which don't emit scrollend.
    pendingPosition = position();
    clearTimeout(timer);
    timer = setTimeout(save, 180);
    const { y, progress } = pendingPosition;
    const previous = controlsVisible;
    if (controlsVisible) {
      turningPoint = Math.min(turningPoint, y);
      if (y - turningPoint >= 64) controlsVisible = false;
    } else {
      turningPoint = Math.max(turningPoint, y);
      if (y <= 8 || turningPoint - y >= 32) controlsVisible = true;
    }
    if (previous !== controlsVisible) turningPoint = y;
    if (previous !== controlsVisible || Math.abs(y - lastReported) >= 32) {
      lastReported = y;
      post({ kind: 'bar', show: controlsVisible, progress });
    }
  }
  const restore = () => {
    if (data.jump != null) focusWord(data.jump, true);
    else if (data.offset > 0) window.scrollTo(0, data.offset);
    resetScrollTracking();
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
  // Android may dismiss its ActionMode before the injected menu callback.
  // Save offsets instead of a live DOM range, which painting would mutate.
  let lastSelection, heldKey;
  function selectedText() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    const parent = range.commonAncestorContainer;
    if (!root.contains(parent)) return null;
    const raw = range.toString();
    const surface = raw.trim();
    if (
      !surface ||
      surface.length > 160 ||
      /[\r\n\u2028\u2029]/.test(surface) ||
      !/[\p{Letter}\p{Number}]/u.test(surface)
    )
      return null;
    const prefix = document.createRange();
    prefix.setStart(root, 0);
    prefix.setEnd(range.startContainer, range.startOffset);
    const start = prefix.toString().length + raw.indexOf(surface);
    if (!text.startsWith(surface, start)) return null;
    const el = parent.nodeType === Node.ELEMENT_NODE ? parent : parent.parentElement;
    return { start, surface, link: linkFor(el) };
  }
  document.addEventListener('selectionchange', () => {
    if (window.getSelection()?.isCollapsed) flushPaint();
    else lastSelection = selectedText();
  });
  const comparable = (value) => value.trim().replace(/\s+/g, ' ');
  window.translateSelection = (value) => {
    cancelHold();
    const selected = window.getSelection()?.isCollapsed ? lastSelection : selectedText();
    lastSelection = null;
    if (
      !selected ||
      typeof value !== 'string' ||
      comparable(selected.surface) !== comparable(value)
    )
      return post({ kind: 'invalidSelection' });
    const { start, surface, link } = selected;
    window.getSelection()?.removeAllRanges();
    flushPaint();
    // Android may also offer Translate for the word we just looked up.
    if (heldKey !== keyOf(start, surface))
      lookup(contextFor(text, start, surface, data.language), link);
    heldKey = null;
  };
  window.clearReaderSelection = () => {
    cancelHold();
    resetScrollTracking();
    touching = false;
    lastSelection = null;
    heldKey = null;
    pendingFocus = null;
    window.getSelection()?.removeAllRanges();
    flushPaint();
  };
  function caretAt(x, y) {
    const pos = document.caretPositionFromPoint?.(x, y);
    const caret = pos ? null : document.caretRangeFromPoint?.(x, y);
    const node = pos?.offsetNode ?? caret?.startContainer;
    const at = pos?.offset ?? caret?.startOffset;
    if (!node || node.nodeType !== 3 || !root.contains(node)) return null;
    return { node, at };
  }
  function point(x, y, origin) {
    // An image can load and move a different word under a stationary finger.
    const { node, at } = origin;
    const current = caretAt(x, y);
    if (current?.node !== node || current.at !== at) return;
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
      const index = range.toString().length;
      const word = wordAt(text, index, data.language);
      if (!word) return;
      // Don't take over a phrase selection or a selection outside this word.
      if (!window.getSelection()?.isCollapsed) {
        const selected = selectedText();
        if (
          !selected ||
          selected.start < word.start ||
          selected.start + selected.surface.length > word.start + word.surface.length ||
          index < selected.start ||
          index >= selected.start + selected.surface.length
        )
          return;
      }
      // For overlap prefer the most specific saved span at the held letter.
      let saved;
      for (const mark of marks.values()) {
        if (
          mark.start <= index &&
          index < mark.start + mark.surface.length &&
          (!saved || mark.surface.length < saved.surface.length)
        )
          saved = mark;
      }
      const tap = saved ? contextFor(text, saved.start, saved.surface, data.language) : word;
      heldKey = keyOf(tap.start, tap.surface);
      lookup(tap, linkFor(node.parentElement));
      return;
    }
  }
  // Stay passive so a WebView can also select text and expose its native
  // Translate / Copy menu. A short press never performs a lookup on release.
  const holdMs = 450;
  let hold;
  function cancelHold() {
    if (hold) clearTimeout(hold.timer);
    hold = null;
  }
  function release() {
    cancelHold();
    touching = false;
    requestAnimationFrame(flushPaint);
  }
  document.addEventListener(
    'touchstart',
    (e) => {
      interacted = true;
      touching = true;
      cancelHold();
      heldKey = null;
      if (!window.getSelection()?.isCollapsed) return;
      lastSelection = null;
      if (e.touches.length !== 1 || !root.contains(e.target) || e.target.closest?.('img')) return;
      const { clientX: x, clientY: y, identifier } = e.touches[0];
      const origin = caretAt(x, y);
      if (!origin) return;
      const left = scrollX;
      const top = scrollY;
      const timer = setTimeout(() => {
        hold = null;
        if (scrollX === left && scrollY === top) point(x, y, origin);
      }, holdMs);
      hold = { x, y, identifier, timer };
    },
    { passive: true },
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      const t = e.touches[0];
      if (
        hold &&
        (e.touches.length !== 1 ||
          t.identifier !== hold.identifier ||
          Math.hypot(hold.x - t.clientX, hold.y - t.clientY) > 9)
      )
        cancelHold();
    },
    { passive: true },
  );
  // Capture scroll from nested tables/code blocks as well as the page.
  window.addEventListener('scroll', cancelHold, { capture: true, passive: true });
  for (const type of ['touchend', 'touchcancel', 'visibilitychange'])
    document.addEventListener(type, release, { passive: true });
  window.addEventListener('blur', release);
  window.addEventListener('pagehide', release);
  requestAnimationFrame(() => {
    restore();
    window.addEventListener('scroll', scrolled, { passive: true });
    document.addEventListener('scrollend', save);
    window.addEventListener('scrollend', save);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') save();
    });
    post({ kind: 'ready', length: text.length });
  });
}
