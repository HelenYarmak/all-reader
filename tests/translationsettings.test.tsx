import { Alert } from 'react-native';
import { getStringAsync, setStringAsync } from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import { fetch } from 'expo/fetch';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { openDatabaseAsync } from 'expo-sqlite';
import Root from '../app/_layout';
import Library from '../app/index';
import Vocabulary from '../app/vocabulary';
import Settings from '../app/settings';
import { defaults } from '@/core/ai/providers';
import { t } from '@/i18n';
import { openTestDb } from './database';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn(), setStringAsync: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ getSharedPayloads: () => [], clearSharedPayloads: jest.fn() }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => process.getBuiltinModule('node:crypto').randomUUID(),
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, input: string) =>
    process.getBuiltinModule('node:crypto').createHash(algorithm).update(input).digest('hex'),
}));
jest.mock('react-native-webview', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    WebView: function MockView({ ref, ...props }: { ref: React.Ref<unknown> }) {
      React.useImperativeHandle(ref, () => ({ injectJavaScript: jest.fn() }));
      return React.createElement('WebView', props);
    },
  };
});

const routes = { _layout: Root, index: Library, vocabulary: Vocabulary, settings: Settings };
const secret = 'synthetic-key-3821';
const read = jest.mocked(getStringAsync);
const write = jest.mocked(setStringAsync);
const call = jest.mocked(fetch);
const press = async (label: string) => fireEvent.press(await screen.findByText(label));
const change = async (label: string, value: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), value);
async function chooseLanguage(label: string, language: string) {
  await fireEvent.press(await screen.findByLabelText(label));
  await change(t.searchLanguages, language);
  await fireEvent.press(await screen.findByRole('radio', { name: language }));
}
const keyInput = () => screen.getByLabelText(t.keyField);
const hint = t.keyHint.replace('{last}', '•••• 3821');

async function settings() {
  await renderRouter(routes, { initialUrl: '/settings' });
  await fireEvent.press(await screen.findByLabelText(t.configureAI));
  await screen.findByLabelText(t.keyField);
}

function translationResponse(text = 'hoja') {
  const content = JSON.stringify({
    translation: text,
    lemma: 'leaf',
    note: 'Una parte de la planta.',
  });
  const value = new TextEncoder().encode(
    JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }] }),
  );
  const read = jest
    .fn()
    .mockResolvedValueOnce({ done: false, value })
    .mockResolvedValue({ done: true });
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    body: { getReader: () => ({ read, releaseLock: jest.fn() }) },
  } as unknown as Awaited<ReturnType<typeof fetch>>;
}

beforeEach(() => {
  jest.clearAllMocks();
  const store = new Map<string, string>();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (slot) => store.get(slot) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (slot, value) => {
    store.set(slot, value);
  });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (slot) => {
    store.delete(slot);
  });
  jest.mocked(openDatabaseAsync).mockImplementation(async () => openTestDb().db);
  read.mockReset().mockResolvedValue(secret);
  write.mockReset().mockResolvedValue(true);
  call.mockReset();
});

test('Paste fills a hidden key and clears a matching clipboard only after saving', async () => {
  await settings();
  expect(read).not.toHaveBeenCalled();
  await chooseLanguage(t.targetLanguage, 'Spanish');
  await press(t.paste);
  expect(keyInput().props).toMatchObject({
    secureTextEntry: true,
    value: secret,
    autoComplete: 'off',
  });
  expect(write).not.toHaveBeenCalled();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  await press(t.saveAI);
  expect(await screen.findByText(t.aiSaved + ' ' + t.clipboardCleared)).toBeTruthy();
  expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledWith('', { android: { isSensitive: true } });
  expect(write.mock.invocationCallOrder[0]!).toBeGreaterThan(
    jest.mocked(SecureStore.setItemAsync).mock.invocationCallOrder[0]!,
  );
  expect(keyInput().props.value).toBe('');
  expect(screen.getByText(hint)).toBeTruthy();
  expect(call).not.toHaveBeenCalled();
  await press(t.close);
  expect(
    await screen.findByText(
      t.settingsReady.replace('{provider}', t.openai).replace('{target}', 'Spanish'),
    ),
  ).toBeTruthy();
});

test('new clipboard contents are preserved when a pasted key is saved', async () => {
  await settings();
  await press(t.paste);
  read.mockResolvedValue('copied after pasting');
  await press(t.saveAI);
  expect(await screen.findByText(t.aiSaved + ' ' + t.clipboardChanged)).toBeTruthy();
  expect(write).not.toHaveBeenCalled();
  expect(screen.getByText(hint)).toBeTruthy();
});

test('a manually entered key requires explicit clipboard access and supports removing the saved key', async () => {
  await settings();
  await change(t.keyField, secret);
  await press(t.saveAI);
  await screen.findByText(t.clipboardPrompt);
  expect(read).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
  await press(t.clipboardPrompt);
  expect(await screen.findByText(t.clipboardCleared)).toBeTruthy();
  expect(write).toHaveBeenCalledTimes(1);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  try {
    await press(t.deleteKey);
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
    const confirm = alert.mock.calls[0]?.[2]?.find((button) => button.style === 'destructive');
    await act(async () => {
      confirm?.onPress?.();
    });
    expect(await screen.findByText(t.keyRemoved)).toBeTruthy();
    expect(screen.queryByText(hint)).toBeNull();
    await press(t.testProvider);
    expect(await screen.findByText(t.aiKeyError)).toBeTruthy();
    expect(call).not.toHaveBeenCalled();
  } finally {
    alert.mockRestore();
  }
});

test('a provider switch discards the draft key and a custom server can be tested without saving', async () => {
  await settings();
  await change(t.keyField, secret);
  await press(t.anthropic);
  expect((await screen.findByLabelText(t.aiModel)).props.value).toBe(defaults.anthropic.model);
  expect(keyInput().props.value).toBe('');
  await press(t.compatible);
  await change(t.aiEndpoint, 'https://reader.example.org');
  await change(t.aiModel, 'local-model');
  call.mockResolvedValueOnce(translationResponse());
  await press(t.testProvider);
  expect(await screen.findByText(t.testSuccess)).toBeTruthy();
  const [url, options] = call.mock.calls[0]!;
  expect(url).toBe('https://reader.example.org/v1/chat/completions');
  expect(options?.headers).not.toHaveProperty('Authorization');
  expect(options?.body).toContain('local-model');
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  await press(t.close);
  expect(await screen.findByText(t.translationSetup)).toBeTruthy();
});

test('setup from a failed lookup keeps the word card open for a real retry using the saved key', async () => {
  await renderRouter(routes);
  await press(t.add);
  await press(t.text);
  const sentence = 'The leaf is green.';
  await change(t.textField, sentence);
  await press(t.saveRead);
  const reader = await screen.findByTestId('reader');
  const message = (data: object) =>
    fireEvent(reader, 'message', { nativeEvent: { data: JSON.stringify(data) } });
  await message({ kind: 'ready', length: sentence.length });
  await message({ kind: 'tap', start: 4, surface: 'leaf', sentence, link: null });
  await press(t.configureAI);
  await chooseLanguage(t.targetLanguage, 'Spanish');
  await press(t.paste);
  await press(t.saveAI);
  await screen.findByText(hint);
  await press(t.close);
  expect(call).not.toHaveBeenCalled();
  call.mockResolvedValueOnce(translationResponse());
  await press(t.retry);
  expect(await screen.findByText('hoja')).toBeTruthy();
  expect(call).toHaveBeenCalledTimes(1);
  const [url, options] = call.mock.calls[0]!;
  expect(url).toBe(defaults.openai.endpoint + '/chat/completions');
  expect(options?.headers).toMatchObject({ Authorization: 'Bearer ' + secret });
  expect(options?.body).toContain('Spanish');
  expect(options?.body).not.toContain(secret);
  call.mockRejectedValueOnce(new Error('offline'));
  await chooseLanguage(t.translateTo + ' Spanish', 'Ukrainian');
  expect(await screen.findByText(t.aiOffline)).toBeTruthy();
  expect(screen.getByText(t.previousTranslation.replace('{language}', 'Spanish'))).toBeTruthy();
  expect(screen.getByText('hoja')).toBeTruthy();
  call.mockResolvedValueOnce(translationResponse('листок'));
  await press(t.retry);
  expect(await screen.findByText('листок')).toBeTruthy();
  expect(call.mock.calls[2]?.[1]?.body).toContain('Ukrainian');
  expect(call.mock.calls[1]?.[1]?.body).toContain('Ukrainian');
  await chooseLanguage(t.translateTo + ' Ukrainian', 'Spanish');
  expect(await screen.findByText('hoja')).toBeTruthy();
  expect(call).toHaveBeenCalledTimes(3);
});

test('the language selected on a card is available in settings even before a key is added', async () => {
  await renderRouter(routes);
  await press(t.add);
  await press(t.text);
  const sentence = 'A bright star.';
  await change(t.textField, sentence);
  await press(t.saveRead);
  const reader = await screen.findByTestId('reader');
  for (const event of [
    { kind: 'ready', length: sentence.length },
    { kind: 'tap', start: 2, surface: 'bright', sentence, link: null },
  ])
    await fireEvent(reader, 'message', { nativeEvent: { data: JSON.stringify(event) } });
  await chooseLanguage(t.translateTo + ' ' + t.defaultTarget, 'Ukrainian');
  await screen.findByLabelText(t.translateTo + ' Ukrainian');
  await press(t.configureAI);
  expect((await screen.findByLabelText(t.targetLanguage)).props.accessibilityValue.text).toBe(
    'Ukrainian',
  );
  expect(call).not.toHaveBeenCalled();
});
