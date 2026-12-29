import { randomUUID } from 'expo-crypto';
import web from '@/web-sources.json';

// JSON is always emitted as data inside a nonce-bearing script, never as markup.
export function literal(value: unknown) {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

export function offlineDocument(js: string, css = '') {
  const nonce = randomUUID().replaceAll('-', '');
  return `<!doctype html><html><head><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src data:; connect-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-src 'none'">
 <meta name="viewport" content="width=device-width, initial-scale=1">
 <style nonce="${nonce}">${css}</style></head>
 <body><script nonce="${nonce}">${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}

export function parserDocument(snapshot: string, url: string) {
  return offlineDocument(
    [
      web.purify,
      web.readability,
      web.extract,
      `
 try{
  const result=extractArticle(${literal(snapshot)},${literal(url)});
  window.ReactNativeWebView.postMessage(JSON.stringify(result));
 }catch {window.ReactNativeWebView.postMessage('{"kind":"failed"}');}`,
    ].join('\n;\n'),
  );
}

export function captureScript(manual = false) {
  return '(' + web.snapshot + ')( ' + String(manual) + ' );true;';
}
