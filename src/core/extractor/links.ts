const tracking = /^(utm_.*|fbclid|gclid|dclid|mc_cid|mc_eid|msclkid|igshid|_hsenc|_hsmi|yclid)$/i;

// WHATWG parsing normalizes decimal, hexadecimal and shortened IPv4 literals.
export function articleUrl(raw: unknown, canonical = true): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (text.length > 4096 || !/^https?:\/\//i.test(text) || /[\u0000-\u0020\\]/.test(text))
    return null;
  try {
    const url = new URL(text);
    const host = url.hostname.toLowerCase().replace(/\.+$/, '');
    if (!host || url.username || url.password || !/^https?:$/.test(url.protocol)) return null;
    if (host.startsWith('[')) {
      // Only public global unicast IPv6. Exclude transition and documentation ranges.
      if (!/^\[[23][\da-f]{3}:/.test(host) || /^\[(?:2001:(?:db8|0|)|2002|3fff):/.test(host))
        return null;
    } else {
      if (
        !host.includes('.') ||
        /(^|\.)(localhost|local|localdomain|internal|test|invalid|lan|home|home\.arpa|intranet|onion|nip\.io|sslip\.io|localtest\.me)$/.test(
          host,
        )
      )
        return null;
      if (/^[\d.]+$/.test(host)) {
        const [a, b, c] = host.split('.').map(Number);
        if (
          a === undefined ||
          b === undefined ||
          a === 0 ||
          a === 10 ||
          a === 127 ||
          a >= 224 ||
          (a === 100 && b >= 64 && b <= 127) ||
          (a === 169 && b === 254) ||
          (a === 172 && b >= 16 && b <= 31) ||
          (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) ||
          (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
          (a === 203 && b === 0 && c === 113)
        )
          return null;
      }
    }
    if (!canonical) return url.href;
    url.hash = '';
    url.hostname = host;
    const keys: string[] = [];
    url.searchParams.forEach((_, key) => {
      if (tracking.test(key)) keys.push(key);
    });
    keys.forEach((key) => url.searchParams.delete(key));
    return url.href;
  } catch {
    return null;
  }
}

export type Incoming = { mode: 'link' | 'text'; value: string; auto: boolean };

export function sharedArticle(
  payloads: readonly { shareType: string; value: string }[],
): Incoming | null {
  const values = payloads
    .filter((p) => ['url', 'text'].includes(p.shareType) && typeof p.value === 'string')
    .map((p) => p.value.trim().slice(0, 600000))
    .filter(Boolean);
  for (const text of values) {
    const raw = text.match(/https?:\/\/[^\s<>"\u0000-\u001f]+/i)?.[0];
    if (raw) {
      let link = raw.replace(/[.,;!?\u3002]+$/u, '');
      if (link.endsWith(')') && !link.includes('(')) link = link.slice(0, -1);
      return { mode: 'link', value: link, auto: true };
    }
  }
  return values.length
    ? { mode: 'text', value: values.join('\n\n').slice(0, 600000), auto: false }
    : null;
}
