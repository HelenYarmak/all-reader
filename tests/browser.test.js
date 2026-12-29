/** @jest-environment ./tests/dom.cjs */
/* global JSDOM, jest, test, afterEach, expect */
import { readFileSync } from 'node:fs';
import { captureScript, parserDocument } from '@/core/extractor/offline';
import { extractedMessage, snapshotMessage } from '@/core/extractor/content';
import { readerDocument } from '@/core/reader';
import { palettes } from '@/ui/theme';
import web from '@/web-sources.json';
import { defaultTypography } from '@/core/db/articles';

jest.mock('expo-crypto', () => ({
  randomUUID: () => process.getBuiltinModule('node:crypto').randomUUID(),
}));
const link = 'https://stories.example.org/news/story';
const windows = [];
afterEach(() => windows.splice(0).forEach((w) => w.close()));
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
test('a real touch dispatch underlines the exact link text while a scroll does nothing', () => {
  const body = extract('story');
  const w = rendered(body);
  const a = w.document.querySelector('article a');
  w.document.caretRangeFromPoint = () => ({ startContainer: a.firstChild, startOffset: 1 });
  w.Range.prototype.getClientRects = () => [{ left: 0, top: 0, right: 10, bottom: 10 }];
  const touch = (type, y = 3) => {
    const e = new w.Event('touch' + type, { bubbles: true });
    e.touches = e.changedTouches = [{ clientX: 3, clientY: y }];
    a.dispatchEvent(e);
  };
  touch('start');
  touch('move', 40);
  touch('end');
  expect(w.ReactNativeWebView.postMessage).toHaveBeenCalledTimes(1);
  touch('start');
  touch('end');
  expect(JSON.parse(message(w))).toMatchObject({
    kind: 'tap',
    surface: 'clock',
    link: 'https://stories.example.org/clocks',
    start: body.plainText.indexOf('clock'),
  });
  expect(a.querySelector('mark').textContent).toBe('clock');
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
