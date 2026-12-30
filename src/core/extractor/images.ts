import { Directory, File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { fetch } from 'expo/fetch';
import type { SavedImage } from '@/core/db/articles';
import { articleUrl } from './links';

const limit = 2 * 1024 * 1024;
const totalLimit = 12 * 1024 * 1024;
function directory() {
  return new Directory(Paths.document, 'SQLite', 'media');
}
export function clearMedia() {
  const dir = directory();
  if (dir.exists) dir.delete();
}
function stored(name: string) {
  if (!/^[a-f0-9-]{36}\.(jpeg|png|gif|webp)$/i.test(name)) throw new Error('Invalid image');
  return new File(directory(), name);
}
export function localUri(name: string) {
  return stored(name).uri;
}
export async function pictureData(name: string) {
  const file = stored(name);
  if (!file.exists || file.size > limit) return null;
  return 'data:image/' + name.split('.').pop() + ';base64,' + (await file.base64());
}
export function removeImages(images: SavedImage[]) {
  for (const image of images) {
    if (!image.filename) continue;
    try {
      const file = stored(image.filename);
      if (file.exists) file.delete();
    } catch {
      /* Missing media is non-fatal. */
    }
  }
}
function format(b: Uint8Array) {
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'jpeg';
  if (b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71) return 'png';
  if (b[0] === 71 && b[1] === 73 && b[2] === 70) return 'gif';
  if (
    b[0] === 82 &&
    b[1] === 73 &&
    b[2] === 70 &&
    b[3] === 70 &&
    b[8] === 87 &&
    b[9] === 69 &&
    b[10] === 66 &&
    b[11] === 80
  )
    return 'webp';
  return null;
}
async function download(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error' });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit || signal.aborted) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

export async function cacheImages(urls: string[], signal: AbortSignal) {
  const images: SavedImage[] = [];
  let used = 0,
    next = 0;
  const stopAt = Date.now() + 14000;
  async function worker() {
    while (next < urls.length && !signal.aborted) {
      const position = next++;
      const url = articleUrl(urls[position]!, false);
      if (!url) continue;
      const record: SavedImage = { position, source_url: url, filename: null };
      images.push(record);
      if (used >= totalLimit || Date.now() >= stopAt) continue;
      const controller = new AbortController();
      const cancel = () => controller.abort();
      const timeout = setTimeout(cancel, Math.min(6000, stopAt - Date.now()));
      signal.addEventListener('abort', cancel);
      try {
        const bytes = await download(url, controller.signal);
        if (!bytes || controller.signal.aborted || used + bytes.length > totalLimit) continue;
        const type = format(bytes);
        if (!type) continue;
        used += bytes.length;
        const filename = randomUUID() + '.' + type;
        directory().create({ intermediates: true, idempotent: true });
        const file = stored(filename);
        file.create();
        try {
          await file.write(bytes);
          record.filename = filename;
        } catch {
          file.delete();
        }
      } catch {
        /* A missing image must never discard the text. */
      } finally {
        clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return images.sort((a, b) => a.position - b.position);
}
