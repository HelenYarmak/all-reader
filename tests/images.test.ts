import { fetch } from 'expo/fetch';
import { cacheImages } from '@/core/extractor/images';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => process.getBuiltinModule('node:crypto').randomUUID(),
}));
jest.mock('expo-file-system', () => ({
  Paths: { document: 'files' },
  Directory: class {
    create() {}
  },
  File: class {
    create() {}
    write() {}
  },
}));
const limit = 2 * 1024 * 1024;
function response(size: number, declared: number | null = null) {
  const bytes = new Uint8Array(size);
  bytes.set([137, 80, 78, 71]);
  const read = jest
    .fn()
    .mockResolvedValueOnce({ done: false, value: bytes })
    .mockResolvedValue({ done: true });
  const cancel = jest.fn();
  return {
    ok: true,
    headers: { get: () => declared },
    body: { getReader: () => ({ read, cancel, releaseLock: jest.fn() }), cancel },
  } as unknown as Awaited<ReturnType<typeof fetch>>;
}
test('image failures, local addresses and oversize responses do not block other media', async () => {
  const get = jest.mocked(fetch);
  get
    .mockRejectedValueOnce(new Error('missing'))
    .mockResolvedValueOnce(response(10, limit + 1))
    .mockResolvedValueOnce(response(limit + 1))
    .mockResolvedValueOnce(response(100));
  const images = await cacheImages(
    [
      'http://127.0.0.1/a',
      'https://example.org/a',
      'https://example.org/b',
      'https://example.org/c',
      'https://example.org/d',
    ],
    new AbortController().signal,
  );
  expect(get).toHaveBeenCalledTimes(4);
  expect(images.map((x) => x.position)).toEqual([1, 2, 3, 4]);
  expect(images.map((x) => x.filename)).toEqual([
    null,
    null,
    null,
    expect.stringMatching(/\.png$/),
  ]);
  expect(get.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error', credentials: 'omit' });
});
test('parallel workers never store more than the combined limit', async () => {
  jest.mocked(fetch).mockImplementation(async () => response(limit));
  const links = Array.from({ length: 10 }, (_, i) => 'https://example.org/' + i);
  const images = await cacheImages(links, new AbortController().signal);
  expect(images.filter((x) => x.filename)).toHaveLength(6);
});
