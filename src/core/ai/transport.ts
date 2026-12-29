import { fetch } from 'expo/fetch';

export type ErrorCode =
  | 'key'
  | 'credit'
  | 'rate'
  | 'offline'
  | 'timeout'
  | 'malformed'
  | 'config'
  | 'service'
  | 'storage';

// Only these codes can reach UI or persistence. Provider messages and native
// errors can contain request headers, so never attach the original cause.
export class TranslationError extends Error {
  constructor(public readonly code: ErrorCode) {
    super(code);
    this.name = 'TranslationError';
  }
}

type Request = { url: string; headers: Record<string, string>; body: object };
type Response = Awaited<ReturnType<typeof fetch>>;
const maxBytes = 32 * 1024;
const timeoutMs = 30000;

// Bound the entire envelope, including reasoning, unexpected fields and
// non-JSON error pages, even if a proxy omits the Content-Length header.
async function readBody(response: Response) {
  const stream = response.body;
  if (!stream) return '';
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await stream.cancel();
    throw new TranslationError('malformed');
  }
  const bytes = new Uint8Array(maxBytes);
  const reader = stream.getReader();
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > maxBytes) {
        await reader.cancel();
        throw new TranslationError('malformed');
      }
      bytes.set(value, length);
      length += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  return new TextDecoder().decode(bytes.subarray(0, length));
}

function failure(status: number, body: string): ErrorCode {
  if (status === 401 || status === 403) return 'key';
  if (
    status === 402 ||
    /insufficient_quota|billing_hard_limit|billing_error|insufficient[_ ]credits?|credit[_ ]balance|out of credits|exceeded your current quota|spend(?:ing)?[_ -](?:limit|cap)|usage_limit_exceeded/i.test(
      body,
    )
  )
    return 'credit';
  if (status === 429) return 'rate';
  if (status === 408 || status === 504) return 'timeout';
  if (status >= 400 && status < 500) return 'config';
  return 'service';
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      reject(new TranslationError('timeout'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop);
  });
}

export async function post({ url, headers, body }: Request, parent: AbortSignal): Promise<string> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (parent.aborted) throw new TranslationError('timeout');
  parent.addEventListener('abort', cancel);
  const deadline = setTimeout(cancel, timeoutMs);
  try {
    const options = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
      body: JSON.stringify(body),
    } as const;
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(url, options);
      const text = await readBody(response);
      if (controller.signal.aborted) throw new TranslationError('timeout');
      if (response.ok) return text;
      const code = failure(response.status, text);
      if (code !== 'rate' || attempt >= 2) throw new TranslationError(code);
      const requested = Number(response.headers.get('retry-after')) * 1000 || 0;
      if (requested >= timeoutMs) throw new TranslationError('rate');
      await wait(Math.max(1000 * 2 ** attempt, requested), controller.signal);
    }
  } catch (error) {
    if (controller.signal.aborted) throw new TranslationError('timeout');
    if (error instanceof TranslationError) throw error;
    if (error instanceof Error && /time(?:out|d ?out)/i.test(error.message))
      throw new TranslationError('timeout');
    throw new TranslationError('offline');
  } finally {
    clearTimeout(deadline);
    parent.removeEventListener('abort', cancel);
  }
}
