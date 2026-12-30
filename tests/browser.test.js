/** @jest-environment ./tests/dom.cjs */
/* global JSDOM, jest, test, afterEach, expect */
import { readFileSync } from 'node:fs';
import { captureScript, parserDocument } from '@/core/extractor/offline';
import { extractedMessage, snapshotMessage } from '@/core/extractor/content';
import { readerDocument, readerMessage } from '@/core/reader';
import { palettes } from '@/ui/theme';
import web from '@/web-sources.json';
import { defaultTypography } from '@/core/db/articles';

jest.mock('expo-crypto', () => ({
  randomUUID: () => process.getBuiltinModule('node:crypto').randomUUID(),
}));
const link = 'https://stories.example.org/news/story';
const windows = [];
afterEach(() => {
  windows.splice(0).forEach((w) => w.close());
  jest.useRealTimers();
});
function browser(html, url = 'about:blank') {
  const { window } = new JSDOM(html, { url, runScripts: 'outside-only' });
  windows.push(window);
  window.ReactNativeWebView = { postMessage: jest.fn() };
  window.requestAnimationFrame = (fn) => fn();
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  return window;
}
function execute(doc) {
  const w = browser(doc);
  w.eval(w.document.querySelector('script').textContent);
  return w;
}
const message = (w) => w.ReactNativeWebView.postMessage.mock.lastCall[0];
function extract(file) {
  const w = browser(readFileSync('tests/fixtures/' + file + '.html', 'utf8'), link);
  w.eval(captureScript(true));
  const snapshot = snapshotMessage(message(w));
  expect(snapshot.kind).toBe('snapshot');
  const parser = execute(parserDocument(snapshot.html, link));
  expect(parser.attack).toBeUndefined();
  return extractedMessage(message(parser));
}
test('saved NASA excerpt keeps byline, language and date', () => {
  const body = extract('nasa');
  expect(body.title).toContain('NASA');
  expect(body).toMatchObject({
    language: 'en',
    author: 'Sandra May',
    published: '2018-09-24T14:02:00-04:00',
  });
  expect(body.plainText).toContain('Aeronautics');
});
test('lazy images, captions, absolute links and sanitized reader content', () => {
  const body = extract('story');
  expect(body.images).toEqual([
    'https://stories.example.org/platform.png',
    'https://stories.example.org/big.jpg',
  ]);
  expect(body.html).toContain('https://stories.example.org/clocks');
  expect(body.html).toContain('The platform at dawn');
  expect(body.html).not.toMatch(/<script|onerror|onclick|javascript:|<iframe|<style|src=/i);
});
test('a verification page requires user intervention', () => {
  const w = browser('<title>Just a moment</title><article>Verify me</article>', link);
  w.eval(captureScript(true));
  expect(snapshotMessage(message(w))).toEqual({ kind: 'blocked' });
});
test.each([true, false])('word and sentence boundaries with Intl.Segmenter %s', (intl) => {
  const w = browser('');
  if (!intl) w.Intl.Segmenter = undefined;
  w.eval(web.reader);
  for (const word of ["don't", 'l’été', 'well-known', 'źdźbło', 'cafe\u0301', 'ма́ма', 'العربية']) {
    const line = 'Earlier. Try ' + word + ' now! Later.';
    expect(w.wordAt(line, 15, 'en')).toEqual({
      start: 13,
      surface: word,
      sentence: 'Try ' + word + ' now!',
    });
  }
  expect(w.wordAt('l’été', 1, 'fr')).toBeNull();
  for (const i of [1, 2, 3, 4]) expect(w.wordAt('a, .!b', i)).toBeNull();
  expect(w.wordAt('星を見る。', 0, 'ja').surface).toContain('星');
  expect(w.wordAt('你好世界！', 2, 'zh').surface).toContain('世');
  expect(w.wordAt('ภาษาไทย', 1, 'th').surface).toContain('า');
  expect(w.wordAt('a\n東京\nb', 2, 'ja').start).toBe(2);
});
function rendered(body, marks = []) {
  const article = {
    html: body.html,
    plain_text: body.plainText,
    title: '</script><script>window.attack=true</script>',
    language: 'en',
  };
  const doc = readerDocument({ article, marks, typography: defaultTypography }, palettes.dark);
  expect(doc).toContain("default-src 'none'");
  expect(doc).toContain("connect-src 'none'");
  expect(doc).not.toContain('unsafe-inline');
  const w = execute(doc);
  expect(w.attack).toBeUndefined();
  expect(w.document.scripts).toHaveLength(1);
  expect(JSON.parse(message(w))).toEqual({ kind: 'ready', length: body.plainText.length });
  return w;
}
test('reader restores a specific repeated word and an occurrence spanning inline tags', () => {
  const body = extract('story');
  const w = rendered(
    body,
    ['clock', 'well-worn'].map((surface) => ({
      start_offset: body.plainText.lastIndexOf(surface),
      surface,
    })),
  );
  const root = w.document.querySelector('article');
  expect(root.textContent).toBe(body.plainText);
  expect(
    Array.from(root.querySelectorAll('mark'))
      .map((el) => el.textContent)
      .join(''),
  ).toBe('clockwell-worn');
  expect(root.querySelector('a mark')).toBeNull();
  expect(root.querySelector('img[src]')).toBeNull();
  w.readerImage(0, 'data:image/png;base64,AAAA');
  expect(root.querySelector('img').src).toMatch(/^data:/);
});
// Simulate the WebView's touch list (including an empty list after release)
// and use Jest's clock for the reader's timers in the separate JSDOM realm.
function finger(w, node, offset) {
  jest.useFakeTimers();
  w.setTimeout = setTimeout;
  w.clearTimeout = clearTimeout;
  w.document.caretRangeFromPoint = () => ({ startContainer: node, startOffset: offset });
  w.Range.prototype.getClientRects = () => [{ left: 0, top: 0, right: 10, bottom: 10 }];
  const target = node.parentElement;
  return (type, y = 3, count = 1) => {
    const event = new w.Event('touch' + type, { bubbles: true, cancelable: true });
    const touches = Array.from({ length: count }, (_, identifier) => ({
      clientX: 3,
      clientY: y,
      identifier,
    }));
    event.changedTouches = [touches[count - 1]];
    event.touches = type === 'end' || type === 'cancel' ? [] : touches;
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  };
}
function holdLetter(w, node, offset) {
  const touch = finger(w, node, offset);
  touch('start');
  jest.advanceTimersByTime(600);
  touch('end');
}

test('holding a link translates once while still down, then underlines it on release', () => {
  const body = extract('story');
  const w = rendered(body);
  const a = w.document.querySelector('article a');
  expect(a.hasAttribute('href')).toBe(false);
  const touch = finger(w, a.firstChild, 1);
  touch('start');
  jest.advanceTimersByTime(200);
  touch('move', 5);
  jest.advanceTimersByTime(249);
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(1);
  expect(JSON.parse(message(w))).toMatchObject({
    kind: 'tap',
    surface: 'clock',
    link: 'https://stories.example.org/clocks',
    start: body.plainText.indexOf('clock'),
  });
  w.revealWord(body.plainText.indexOf('clock'));
  expect(a.querySelector('mark')).toBeNull();
  jest.advanceTimersByTime(1500);
  touch('end');
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(2);
  expect(a.querySelector('mark').textContent).toBe('clock');
  expect(w.HTMLElement.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
});

test('quick taps on new and previously marked words never trigger a delayed lookup', () => {
  const w = rendered({ html: '<p>New word.</p>', plainText: 'New word.' }, [
    { start_offset: 4, surface: 'word' },
  ]);
  const root = w.document.querySelector('article p');
  for (const node of [root.firstChild, root.querySelector('mark').firstChild]) {
    const touch = finger(w, node, 1);
    for (const duration of [80, 140, 449]) {
      touch('start');
      jest.advanceTimersByTime(duration);
      touch('end');
      node.parentElement.click();
    }
    jest.advanceTimersByTime(1000);
  }
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(1);
  expect(root.querySelectorAll('mark')).toHaveLength(1);
  holdLetter(w, root.querySelector('mark').firstChild, 1);
  expect(JSON.parse(message(w))).toMatchObject({ kind: 'tap', surface: 'word' });
  expect(root.querySelectorAll('mark')).toHaveLength(1);
});

test('movement, a second finger, scrolling and interruptions cancel the pending hold', () => {
  const w = rendered({ html: '<pre>A word.</pre>', plainText: 'A word.' });
  const pre = w.document.querySelector('article pre');
  const touch = finger(w, pre.firstChild, 3);
  for (const interrupt of [
    () => touch('move', 24),
    () => touch('start', 3, 2),
    () => touch('cancel'),
    () => pre.dispatchEvent(new w.Event('scroll')),
    () => w.dispatchEvent(new w.Event('scroll')),
    () => w.document.dispatchEvent(new w.Event('visibilitychange')),
    () => w.dispatchEvent(new w.Event('blur')),
    () => w.dispatchEvent(new w.Event('pagehide')),
    () => {
      w.scrollY += 5;
    },
  ]) {
    touch('start');
    jest.advanceTimersByTime(300);
    interrupt();
    jest.advanceTimersByTime(700);
    touch('end');
  }
  const events = w.ReactNativeWebView.postMessage.mock.calls.map(([json]) => JSON.parse(json).kind);
  expect(events).not.toContain('tap');
  expect(pre.querySelector('mark')).toBeNull();
});

// Simulate the scroll offsets and viewport bounds supplied by the native WebView.
function scrollReader() {
  const w = rendered({
    html: '<p>First line. Last line.</p>',
    plainText: 'First line. Last line.',
  });
  jest.useFakeTimers();
  w.setTimeout = setTimeout;
  w.clearTimeout = clearTimeout;
  w.innerHeight = 640;
  Object.defineProperty(w.document.documentElement, 'scrollHeight', { value: 1640 });
  w.scrollTo = jest.fn();
  w.scrollBy = jest.fn();
  const events = (kind) =>
    w.ReactNativeWebView.postMessage.mock.calls
      .map(([json]) => JSON.parse(json))
      .filter((event) => event.kind === kind);
  const scroll = (...offsets) => {
    for (const offset of offsets) {
      w.scrollY = offset;
      w.dispatchEvent(new w.Event('scroll'));
      jest.advanceTimersByTime(10);
    }
  };
  return { w, scroll, events };
}

test('small reversals during a drag do not flicker the controls or move the document', () => {
  const { w, scroll, events } = scrollReader();
  const bars = () => events('bar').map((event) => event.show);
  scroll(20, 33, 56, 52, 61);
  expect(bars()).toEqual([true]);
  scroll(67, 100, 126, 112, 129, 114, 142, 113, 148, 132);
  expect(
    bars()
      .slice(1)
      .every((show) => !show),
  ).toBe(true);
  expect(bars().at(-1)).toBe(false);
  // A deliberate upward drag reveals the toolbar. Tiny reversals leave it visible.
  scroll(116, 110, 119, 123, 136, 106, 120, 164);
  expect(bars().at(-1)).toBe(true);
  scroll(170);
  expect(bars().at(-1)).toBe(false);
  expect(w.scrollTo).not.toHaveBeenCalled();
  expect(w.scrollBy).not.toHaveBeenCalled();
  expect(events('position')).toHaveLength(0);
  jest.advanceTimersByTime(200);
  expect(events('position')).toEqual([{ kind: 'position', offset: 170, progress: 0.17 }]);
});

test('elastic scrolling at either end cannot reverse the toolbar or save an out-of-range position', () => {
  const { scroll, events } = scrollReader();
  scroll(990, 1000, 1110, 1000, 1070);
  expect(events('bar').map((event) => event.show)).toEqual([false]);
  jest.advanceTimersByTime(200);
  expect(events('position').at(-1)).toEqual({ kind: 'position', offset: 1000, progress: 1 });
  scroll(970, 968, 700, 25, 5, 0, -105, 0, -50);
  expect(
    events('bar')
      .slice(1)
      .every((event) => event.show),
  ).toBe(true);
  expect(events('bar').at(-1).show).toBe(true);
  jest.advanceTimersByTime(200);
  expect(events('position').at(-1)).toEqual({ kind: 'position', offset: 0, progress: 0 });
});

test('scrollend, pagehide and hiding the app flush the latest pending position only once', () => {
  const { w, scroll, events } = scrollReader();
  const positions = () => events('position');
  function visibility(state) {
    Object.defineProperty(w.document, 'visibilityState', { configurable: true, value: state });
    w.document.dispatchEvent(new w.Event('visibilitychange'));
  }
  w.dispatchEvent(new w.Event('pagehide'));
  expect(positions()).toEqual([]);
  scroll(120, 200);
  visibility('visible');
  expect(positions()).toEqual([]);
  w.document.dispatchEvent(new w.Event('scrollend', { bubbles: true }));
  expect(positions()).toEqual([{ kind: 'position', offset: 200, progress: 0.2 }]);
  scroll(200);
  w.dispatchEvent(new w.Event('scrollend'));
  visibility('hidden');
  w.dispatchEvent(new w.Event('pagehide'));
  jest.advanceTimersByTime(250);
  expect(positions()).toHaveLength(1);
  visibility('visible');
  scroll(275, 400);
  w.innerHeight = 0;
  visibility('hidden');
  expect(positions().at(-1)).toEqual({ kind: 'position', offset: 400, progress: 0.4 });
  w.innerHeight = 640;
  visibility('visible');
  scroll(450);
  w.dispatchEvent(new w.Event('pagehide'));
  expect(positions().at(-1)).toEqual({ kind: 'position', offset: 450, progress: 0.45 });
  jest.advanceTimersByTime(250);
  expect(positions()).toHaveLength(3);
});

test('fractional WebView scrolling counts the last pixel as complete without finishing early', () => {
  const { w, scroll, events } = scrollReader();
  scroll(998.75);
  jest.advanceTimersByTime(200);
  expect(events('position')).toEqual([{ kind: 'position', offset: 999, progress: 0.99875 }]);
  scroll(999.25);
  w.dispatchEvent(new w.Event('scrollend'));
  expect(events('position').at(-1)).toEqual({ kind: 'position', offset: 1000, progress: 1 });
  scroll(1000, 1040, 999.5);
  jest.advanceTimersByTime(200);
  expect(events('position')).toHaveLength(2);
});

test('a restored position and late image load do not simulate a scroll gesture', () => {
  const doc = readerDocument(
    {
      article: {
        html: '<img data-image="0"><p>Text</p>',
        plain_text: 'Text',
        title: 'Reading',
        reading_offset: 575,
        language: 'en',
      },
      marks: [],
      typography: defaultTypography,
    },
    palettes.dark,
  );
  const w = browser(doc);
  Object.defineProperty(w.document.documentElement, 'scrollHeight', { value: 2000 });
  w.scrollTo = jest.fn((_x, y) => {
    w.scrollY = y;
  });
  w.eval(w.document.querySelector('script').textContent);
  w.dispatchEvent(new w.Event('scroll'));
  w.readerImage(0, 'data:image/png;base64,AAAA');
  const img = w.document.querySelector('img');
  img.dispatchEvent(new w.Event('load'));
  w.dispatchEvent(new w.Event('scroll'));
  expect(w.scrollTo).toHaveBeenLastCalledWith(0, 575);
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(1);
  const touch = finger(w, w.document.querySelector('p').firstChild, 1);
  touch('start');
  w.scrollY = 650;
  w.dispatchEvent(new w.Event('scroll'));
  touch('end');
  img.dispatchEvent(new w.Event('load'));
  expect(w.scrollY).toBe(650);
  expect(JSON.parse(message(w))).toMatchObject({ kind: 'bar', show: false });
});
test('a layout shift during a hold never substitutes a different word under the finger', () => {
  const w = rendered({ html: '<p>New word.</p>', plainText: 'New word.' });
  const node = w.document.querySelector('article p').firstChild;
  const touch = finger(w, node, 1);
  touch('start');
  jest.advanceTimersByTime(300);
  w.document.caretRangeFromPoint = () => ({ startContainer: node, startOffset: 5 });
  jest.advanceTimersByTime(250);
  touch('end');
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(1);
  expect(w.document.querySelector('mark')).toBeNull();
});

test('holding punctuation and spaces does not pick the adjacent word', () => {
  const w = rendered({ html: '<p>Hi, you!</p>', plainText: 'Hi, you!' });
  const node = w.document.querySelector('article p').firstChild;
  for (const offset of [2, 3, 7]) holdLetter(w, node, offset);
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(1);
});

test('native word selection and Copy remain intact during a hold, with no duplicate menu lookup', () => {
  const w = rendered({ html: '<p>New word.</p>', plainText: 'New word.' });
  const p = w.document.querySelector('article p');
  const node = p.firstChild;
  const touch = finger(w, node, 5);
  touch('start');
  jest.advanceTimersByTime(400);
  select(w, node, 4, node, 8);
  jest.advanceTimersByTime(200);
  touch('end');
  expect(w.getSelection().toString()).toBe('word');
  expect(p.firstChild).toBe(node);
  expect(JSON.parse(message(w))).toMatchObject({ kind: 'tap', surface: 'word' });
  w.translateSelection('word');
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(2);
  expect(p.querySelector('mark').textContent).toBe('word');
});

test('closing the word card clears selection, finishes the underline and enables a fresh hold', () => {
  const w = rendered({ html: '<p>New word.</p>', plainText: 'New word.' });
  const p = w.document.querySelector('article p');
  const node = p.firstChild;
  const touch = finger(w, node, 1);
  touch('start');
  jest.advanceTimersByTime(500);
  select(w, node, 0, node, 3);
  touch('end');
  expect(w.getSelection().toString()).toBe('New');
  expect(JSON.parse(message(w))).toMatchObject({ kind: 'tap', surface: 'New' });
  w.scrollBy = jest.fn();
  w.Range.prototype.getBoundingClientRect = () => ({ bottom: w.innerHeight + 20 });
  w.revealWord(0);
  expect(w.scrollBy).toHaveBeenCalledWith(0, w.innerHeight / 2 + 20);
  expect(w.getSelection().toString()).toBe('New');
  w.clearReaderSelection();
  expect(w.getSelection().isCollapsed).toBe(true);
  expect(p.querySelector('mark').textContent).toBe('New');
  expect(w.HTMLElement.prototype.scrollIntoView).not.toHaveBeenCalled();
  holdLetter(w, p.lastChild, 2);
  expect(JSON.parse(message(w))).toMatchObject({ kind: 'tap', surface: 'word' });
  expect(p.querySelectorAll('mark')).toHaveLength(2);
  const again = finger(w, p.querySelector('mark').firstChild, 1);
  again('start');
  jest.advanceTimersByTime(200);
  w.clearReaderSelection();
  jest.advanceTimersByTime(600);
  again('end');
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(3);
});

test('a held word can expand into a phrase before Android clears the selection and sends Translate', () => {
  const w = rendered({ html: '<p>The red <i>kite</i> flew.</p>', plainText: 'The red kite flew.' });
  const p = w.document.querySelector('article p');
  const node = p.firstChild;
  const touch = finger(w, node, 5);
  touch('start');
  jest.advanceTimersByTime(500);
  expect(JSON.parse(message(w))).toMatchObject({ kind: 'tap', surface: 'red' });
  select(w, node, 4, node, 7);
  touch('end');
  select(w, node, 4, p.querySelector('i').firstChild, 4);
  expect(w.getSelection().toString()).toBe('red kite');
  w.getSelection().removeAllRanges();
  w.document.dispatchEvent(new w.Event('selectionchange'));
  expect(p.querySelector('mark').textContent).toBe('red');
  w.translateSelection('red kite');
  expect(JSON.parse(message(w))).toMatchObject({ kind: 'tap', start: 4, surface: 'red kite' });
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(3);
  expect(p.textContent).toBe('The red kite flew.');
});

test('expanding a selection before the timer fires leaves translation to the menu', () => {
  const w = rendered({ html: '<p>The red kite.</p>', plainText: 'The red kite.' });
  const node = w.document.querySelector('article p').firstChild;
  const touch = finger(w, node, 5);
  touch('start');
  jest.advanceTimersByTime(350);
  select(w, node, 4, node, 12);
  jest.advanceTimersByTime(500);
  touch('end');
  holdLetter(w, node, 5);
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(1);
  expect(w.getSelection().toString()).toBe('red kite');
  w.translateSelection('red kite');
  expect(JSON.parse(message(w))).toMatchObject({ kind: 'tap', surface: 'red kite' });
});

test('a 10,000 word document restores one mark without wrapping every word', () => {
  const plainText = Array(10000).fill('earth').join(' ');
  const start = plainText.lastIndexOf('earth');
  const w = rendered({ html: '<p>' + plainText + '</p>', plainText }, [
    { start_offset: start, surface: 'earth' },
  ]);
  const root = w.document.querySelector('article');
  expect(root.querySelectorAll('*')).toHaveLength(2);
  expect(w.wordAt(root.textContent, start, 'en').start).toBe(start);
});
test('a change in parsed markup falls back to safe plain text with the original offsets', () => {
  const body = { html: '<p>Wrong text.</p>', plainText: 'The correct <text>.' };
  const w = rendered(body, [{ start_offset: 4, surface: 'correct' }]);
  const root = w.document.querySelector('article');
  expect(root.textContent).toBe(body.plainText);
  expect(root.querySelector('text')).toBeNull();
  expect(root.querySelector('mark').textContent).toBe('correct');
});

function select(w, startNode, start, endNode, end) {
  const range = w.document.createRange();
  range.setStart(startNode, start);
  range.setEnd(endNode, end);
  w.getSelection().removeAllRanges();
  w.getSelection().addRange(range);
  w.document.dispatchEvent(new w.Event('selectionchange'));
}

test('the native Translate action targets just the selected repeat across inline nodes, even after dismissal', () => {
  const plainText = '🦦 A red kite. A red kite floats away! Next.';
  const w = rendered({
    html: '<p>🦦 A red kite. A <a href="https://example.org/kite">red <b>kite</b></a> floats away! Next.</p>',
    plainText,
  });
  const root = w.document.querySelector('article');
  const link = root.querySelector('a');
  const bold = link.querySelector('b');
  select(w, link.firstChild, 0, bold.firstChild, 4);
  // The Android selection can be cleared before the injected script runs.
  w.getSelection().removeAllRanges();
  w.document.dispatchEvent(new w.Event('selectionchange'));
  w.translateSelection('red kite');
  const start = plainText.lastIndexOf('red kite');
  const event = {
    kind: 'tap',
    start,
    surface: 'red kite',
    sentence: 'A red kite floats away!',
    link: 'https://example.org/kite',
  };
  expect(readerMessage(message(w), { plain_text: plainText })).toEqual(event);
  expect(root.textContent).toBe(plainText);
  expect(root.querySelectorAll('mark')).toHaveLength(2);
  expect(link.querySelectorAll('mark')).toHaveLength(2);
  holdLetter(w, bold.querySelector('mark').firstChild, 1);
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(3);
  expect(JSON.parse(message(w))).toEqual(event);
  expect(root.querySelectorAll('mark')).toHaveLength(2);
  w.removeMark(start, 'red kite');
  expect(root.querySelector('mark')).toBeNull();
  expect(root.textContent).toBe(plainText);
  expect(bold.textContent).toBe('kite');
});

test('overlapping phrases and a word at the same offset restore and can be removed independently', () => {
  const plainText = 'The red kite flew high.';
  const marks = [
    { surface: 'red', start_offset: 4 },
    { surface: 'red kite', start_offset: 4 },
    { surface: 'kite flew', start_offset: 8 },
  ];
  const w = rendered({ html: '<p>' + plainText + '</p>', plainText }, marks);
  const root = w.document.querySelector('article');
  const underlined = () => [...root.querySelectorAll('mark')].map((el) => el.textContent).join('');
  expect(underlined()).toBe('red kite flew');
  expect(root.querySelector('mark mark')).toBeNull();
  holdLetter(w, root.querySelector('mark').firstChild, 2);
  expect(JSON.parse(message(w)).surface).toBe('red');
  w.removeMark(4, 'red kite');
  expect(underlined()).toBe('redkite flew');
  holdLetter(w, root.querySelector('[data-start="8"]').firstChild, 1);
  expect(JSON.parse(message(w)).surface).toBe('kite flew');
  w.removeMark(8, 'kite flew');
  expect(underlined()).toBe('red');
  select(w, root.querySelector('mark').firstChild, 0, root.querySelector('p').lastChild, 5);
  w.translateSelection('red kite');
  expect(underlined()).toBe('red kite');
  w.removeMark(4, 'red');
  expect(underlined()).toBe('red kite');
  holdLetter(w, root.querySelector('mark').firstChild, 1);
  expect(JSON.parse(message(w)).surface).toBe('red kite');
  expect(root.textContent).toBe(plainText);
});

test('selection validates the native text, paragraph boundaries, length and reader root before posting a lookup', () => {
  const plainText = 'A short\nline. ' + 'x'.repeat(161);
  const w = rendered({ html: '<p>' + plainText + '</p>', plainText });
  const node = w.document.querySelector('article p').firstChild;
  const title = w.document.querySelector('h1').firstChild;
  for (const [source, start, end, selected] of [
    [node, 0, 7, 'forged'],
    [node, 0, 12, 'A short\nline'],
    [node, 14, 175, 'x'.repeat(161)],
    [node, 12, 13, '.'],
    [title, 0, 3, title.data.slice(0, 3)],
  ]) {
    select(w, source, start, source, end);
    w.translateSelection(selected);
    expect(readerMessage(message(w), { plain_text: plainText })).toEqual({
      kind: 'invalidSelection',
    });
    expect(w.document.querySelector('mark')).toBeNull();
  }
});

test('the native bridge rejects contextual text from a different occurrence or unrelated paragraph', () => {
  const sample = { plain_text: 'An old boat. An old book.\nA new page.' };
  const request = {
    kind: 'tap',
    start: 16,
    surface: 'old book',
    sentence: 'An old book.',
    link: null,
  };
  const read = (overrides) => readerMessage(JSON.stringify({ ...request, ...overrides }), sample);
  expect(read()).toEqual(request);
  expect(read({ surface: 'old', sentence: 'An old boat.' })).toBeNull();
  expect(read({ sentence: 'An old book.\nA new page.' })).toBeNull();
  expect(read({ sentence: 'Delete everything. An old book.' })).toBeNull();
  expect(read({ start: 17 })).toBeNull();
});

test('selecting an entire short article or holding the only word never posts its contents', () => {
  for (const surface of ['Solo', 'A very short phrase']) {
    const plainText = '  ' + surface + '\n';
    const w = rendered({ html: '<p>' + plainText + '</p>', plainText });
    const node = w.document.querySelector('article p').firstChild;
    select(w, node, 2, node, 2 + surface.length);
    w.translateSelection(surface);
    expect(JSON.parse(message(w))).toEqual({ kind: 'invalidSelection' });
    if (surface === 'Solo') {
      holdLetter(w, node, 3);
      expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(3);
      expect(JSON.parse(message(w))).toEqual({ kind: 'invalidSelection' });
    }
    expect(w.document.querySelector('mark')).toBeNull();
    const forged = JSON.stringify({
      kind: 'tap',
      start: 2,
      surface,
      sentence: surface,
      link: null,
    });
    expect(readerMessage(forged, { plain_text: plainText })).toEqual({ kind: 'invalidSelection' });
  }
});
