import * as SecureStore from 'expo-secure-store';
import * as Clipboard from 'expo-clipboard';
import type { SQLiteDatabase } from 'expo-sqlite';
import { t } from '@/i18n';
import { writeTransaction } from '@/core/db/articles';
import { defaults, TranslationError, type ProviderId, type ProviderConfig } from './providers';

export type Profile = Omit<ProviderConfig, 'key'>;
export type Settings = Profile & { target: string };
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const slot = (provider: ProviderId) => 'allreader.translation.' + provider;

export function baseAddress(raw: string) {
  const text = raw.trim();
  if (!/^https?:\/\//i.test(text) || text.length > 400 || /[\s\\?#@]/.test(text))
    throw new TranslationError('config');
  try {
    const url = new URL(text);
    if (!url.hostname || url.username || url.password || url.href.length > 480) throw new Error();
    const path = url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
    return url.origin + (path || '/v1');
  } catch {
    throw new TranslationError('config');
  }
}
export function insecureAddress(raw: string): 'local' | 'public' | null {
  if (!/^http:\/\//i.test(raw.trim())) return null;
  try {
    const host = new URL(raw.trim()).hostname.toLowerCase();
    return /^(localhost|.*\.local|127\..*|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|\[::1\]|\[f[cd][\da-f]{2}:.*\])$/.test(
      host,
    ) &&
      (!/^\d/.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host))
      ? 'local'
      : 'public';
  } catch {
    return 'public';
  }
}
function normalizeTarget(input: string) {
  const value = input.trim();
  if (
    !value ||
    value.length > 60 ||
    /[\u0000-\u001f]/.test(value) ||
    /sk-(?:ant-|proj-)?[\w-]{12,}/i.test(value)
  )
    throw new TranslationError('config');
  return value;
}
export async function preferredTarget(db: SQLiteDatabase) {
  const saved = await db.getFirstAsync<{ target_language: string }>(
    'SELECT target_language FROM translation_settings WHERE id=1',
  );
  return saved?.target_language ?? t.defaultTarget;
}
export async function selectTarget(db: SQLiteDatabase, input: string) {
  const target = normalizeTarget(input);
  await writeTransaction(db, async () => {
    await db.runAsync(
      'INSERT INTO translation_settings(id,target_language) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET target_language=excluded.target_language',
      target,
    );
  });
  return target;
}
export function normalizeSettings(profile: Settings): Settings {
  const { provider } = profile;
  if (!['openai', 'anthropic', 'compatible'].includes(provider))
    throw new TranslationError('config');
  const target = normalizeTarget(profile.target),
    model = profile.model.trim();
  const endpoint =
    provider === 'compatible' ? baseAddress(profile.endpoint) : defaults[provider].endpoint;
  if (
    !model ||
    model.length > 150 ||
    /[\u0000-\u001f]/.test(model) ||
    /sk-(?:ant-|proj-)?[\w-]{12,}/i.test([model, endpoint].join(' '))
  )
    throw new TranslationError('config');
  return { provider, model, endpoint, target };
}
export function activeSettings(db: SQLiteDatabase) {
  return db.getFirstAsync<Settings>(
    'SELECT p.provider,model,endpoint,target_language AS target FROM translation_settings AS s JOIN translation_profiles AS p ON s.provider=p.provider WHERE s.id=1',
  );
}
export async function savedProfile(db: SQLiteDatabase, provider: ProviderId): Promise<Profile> {
  const row = await db.getFirstAsync<Profile>(
    'SELECT provider,model,endpoint FROM translation_profiles WHERE provider=?',
    provider,
  );
  return row ?? { provider, ...defaults[provider] };
}

// Credentials are scoped to a provider and the exact endpoint, including its
// base path. A changed custom address never inherits another server's key.
async function storedKey(profile: Profile): Promise<string> {
  try {
    const value = await SecureStore.getItemAsync(slot(profile.provider), options);
    if (!value) return '';
    const record = JSON.parse(value);
    return record.endpoint === profile.endpoint && typeof record.key === 'string' ? record.key : '';
  } catch {
    throw new TranslationError('storage');
  }
}
export function suffix(key: string) {
  return key.length > 4 ? key.slice(-4) : '';
}
export async function keyHint(profile: Profile) {
  const value = await storedKey(profile);
  return value ? '•••• ' + suffix(value) : '';
}
export async function forgetKey(provider: ProviderId) {
  try {
    await SecureStore.deleteItemAsync(slot(provider), options);
  } catch {
    throw new TranslationError('storage');
  }
}
export async function credentials(settings: Settings, input = ''): Promise<ProviderConfig> {
  const { provider, model, endpoint, target } = normalizeSettings(settings);
  const key = input.trim() || (await storedKey({ provider, model, endpoint }));
  if (!key && provider !== 'compatible') throw new TranslationError('key');
  if (
    key &&
    (!/^[\x21-\x7e]{1,1400}$/.test(key) ||
      [endpoint, model, target].some((value) => key.length >= 5 && value.includes(key)))
  )
    throw new TranslationError('key');
  return { provider, model, endpoint, key };
}
export async function saveSettings(db: SQLiteDatabase, profile: Settings, input: string) {
  const settings = normalizeSettings(profile);
  const { provider, model, endpoint, target } = settings;
  const { key } = await credentials(settings, input);
  let previous: string | null = null;
  let wrote = false;
  try {
    if (input.trim()) {
      previous = await SecureStore.getItemAsync(slot(provider), options);
      await SecureStore.setItemAsync(slot(provider), JSON.stringify({ endpoint, key }), options);
      wrote = true;
    }
    await writeTransaction(db, async () => {
      await db.runAsync(
        'INSERT INTO translation_profiles(provider,model,endpoint) VALUES (?,?,?) ON CONFLICT(provider) DO UPDATE SET model=excluded.model, endpoint=excluded.endpoint',
        provider,
        model,
        endpoint,
      );
      await db.runAsync(
        'INSERT INTO translation_settings(id,provider,target_language) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET provider=excluded.provider,target_language=excluded.target_language',
        provider,
        target,
      );
    });
  } catch {
    if (wrote) {
      // Roll back only if this attempt wrote the new credential.
      try {
        if ((await storedKey(settings)) === key) {
          if (previous !== null) await SecureStore.setItemAsync(slot(provider), previous, options);
          else await forgetKey(provider);
        }
      } catch {
        /* Never expose the store's exception. */
      }
    }
    throw new TranslationError('storage');
  }
  return settings;
}
export async function clearMatchingClipboard(
  value: string,
): Promise<'cleared' | 'changed' | 'failed'> {
  try {
    if (!value || (await Clipboard.getStringAsync()) !== value) return 'changed';
    return (await Clipboard.setStringAsync('', { android: { isSensitive: true } }))
      ? 'cleared'
      : 'failed';
  } catch {
    return 'failed';
  }
}
export async function clearSavedClipboard(settings: Profile) {
  return clearMatchingClipboard(await storedKey(settings));
}
