// The root reads the raw native payload. Never treat a deep-link parameter as a shared URL.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    return new URL(path).hostname === 'expo-sharing' ? '/' : path;
  } catch {
    return path.startsWith('/') ? path : '/';
  }
}
