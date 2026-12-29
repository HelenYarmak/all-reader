import { getStringAsync } from 'expo-clipboard';
import { getSharedPayloads, clearSharedPayloads } from 'expo-sharing';
import { Alert, Linking } from 'react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { openDatabaseAsync } from 'expo-sqlite';
import Root from '../app/_layout';
import Library from '../app/index';
import Vocabulary from '../app/vocabulary';
import Settings from '../app/settings';
import { messagesFor, t } from '@/i18n';
import { openTestDb } from './database';

jest.mock('react-native-webview', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    WebView: function MockView({ ref, ...props }: { ref: React.Ref<unknown> }) {
      React.useImperativeHandle(ref, () => ({ injectJavaScript: jest.fn() }));
      return React.createElement('WebView', props);
    },
  };
});
jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn() }));
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-sharing', () => ({
  getSharedPayloads: jest.fn(() => []),
  clearSharedPayloads: jest.fn(),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => process.getBuiltinModule('node:crypto').randomUUID(),
}));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
const routes = { _layout: Root, index: Library, vocabulary: Vocabulary, settings: Settings };
const open = jest.mocked(openDatabaseAsync);

beforeEach(() => {
  open.mockReset().mockImplementation(async () => openTestDb().db);
});

test('the library opens offline, switches folders and navigates to both other tabs', async () => {
  const router = await renderRouter(routes);
  expect(await screen.findByText(t.inboxTitle)).toBeTruthy();
  await fireEvent.press(screen.getByText(t.later));
  expect(await screen.findByText(t.laterTitle)).toBeTruthy();
  await fireEvent.press(screen.getByText(t.archive));
  expect(await screen.findByText(t.archiveTitle)).toBeTruthy();
  await fireEvent.press(screen.getByText(t.vocabulary));
  expect(await screen.findByText(t.wordsTitle)).toBeTruthy();
  expect(router.getPathname()).toBe('/vocabulary');
  await fireEvent.press(screen.getByText(t.settings));
  expect(await screen.findByText(t.appearance)).toBeTruthy();
  expect(router.getPathname()).toBe('/settings');
  const option = (name: string) => screen.getByRole('radio', { name, checked: true });
  expect(option(t.dark)).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: t.light }));
  expect(option(t.light)).toBeTruthy();
  expect(open).toHaveBeenCalledTimes(1);
});

test('a database failure offers a retry without exposing the exception', async () => {
  open.mockRejectedValueOnce(new Error('private error details'));
  await renderRouter(routes);
  expect(await screen.findByText(t.openError)).toBeTruthy();
  expect(screen.queryByText(/private error/)).toBeNull();
  await fireEvent.press(screen.getByText(t.retry));
  expect(await screen.findByText(t.inboxTitle)).toBeTruthy();
  expect(open).toHaveBeenCalledTimes(2);
});

test('unavailable locales fall back to English', () => {
  expect(messagesFor('zz-XX')).toEqual(messagesFor('en'));
});

test('a failed preference write keeps the previous theme and can be retried', async () => {
  const { db } = openTestDb();
  open.mockResolvedValueOnce(db);
  jest.spyOn(db, 'runAsync').mockRejectedValueOnce(new Error('disk full'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  try {
    await renderRouter(routes, { initialUrl: '/settings' });
    const light = await screen.findByRole('radio', { name: t.light });
    await fireEvent.press(light);
    expect(alert).toHaveBeenCalledWith(t.saveError, t.saveHelp);
    expect(screen.getByRole('radio', { name: t.dark, checked: true })).toBeTruthy();
    await fireEvent.press(light);
    expect(screen.getByRole('radio', { name: t.light, checked: true })).toBeTruthy();
  } finally {
    alert.mockRestore();
  }
});

test('a browser share enters the importer, waits at a prompt and opens the saved reader', async () => {
  const url = 'https://stories.example.org/news';
  jest
    .mocked(getSharedPayloads)
    .mockReturnValueOnce([{ value: 'My story\n' + url + '?utm_campaign=ad', shareType: 'text' }]);
  await renderRouter(routes);
  const site = await screen.findByTestId('site', { includeHiddenElements: true });
  expect(site.props.source.uri).toBe(url);
  expect(clearSharedPayloads).toHaveBeenCalled();
  const send = (testID: string, payload: object) =>
    fireEvent(screen.getByTestId(testID, { includeHiddenElements: true }), 'message', {
      nativeEvent: { url: 'https://stories.example.org', data: JSON.stringify(payload) },
    });
  await send('site', { kind: 'blocked' });
  expect(await screen.findByText(t.pageHelp)).toBeTruthy();
  await fireEvent.press(screen.getByText(t.save));
  await send('site', { kind: 'snapshot', html: '<article>Saved</article>', url });
  expect(await screen.findByTestId('parser', { includeHiddenElements: true })).toBeTruthy();
  await send('parser', {
    kind: 'article',
    html: '<p>Some words.</p>',
    plainText: 'Some words.',
    title: 'My test story',
    author: null,
    published: null,
    language: 'en',
    images: [],
  });
  expect(await screen.findByTestId('reader')).toBeTruthy();
  await send('reader', { kind: 'ready', length: 11 });
  await send('reader', {
    kind: 'tap',
    start: 5,
    surface: 'words',
    sentence: 'Some words.',
    link: null,
  });
  expect(await screen.findByText(t.demoExplanation)).toBeTruthy();
  await fireEvent.press(screen.getByText(t.close));
  expect(await screen.findByText('My test story')).toBeTruthy();
  await fireEvent.press(screen.getByText(t.add));
  await fireEvent.changeText(screen.getByLabelText(t.address), url);
  await fireEvent.press(screen.getByText(t.saveRead));
  expect(await screen.findByTestId('reader')).toBeTruthy();
  expect(screen.queryByTestId('site', { includeHiddenElements: true })).toBeNull();
  await fireEvent.press(screen.getByText(t.close));
  await fireEvent.press(screen.getByText(t.vocabulary));
  expect(await screen.findByText('words')).toBeTruthy();
});
test('manual text import still works if no sharing entitlement is available', async () => {
  jest.mocked(getSharedPayloads).mockImplementationOnce(() => {
    throw new Error('unavailable');
  });
  await renderRouter(routes);
  await fireEvent.press(await screen.findByText(t.add));
  await fireEvent.changeText(screen.getByLabelText(t.address), 'http://localhost:9000/');
  await fireEvent.press(screen.getByText(t.saveRead));
  expect(await screen.findByText(t.invalid)).toBeTruthy();
  await fireEvent.press(screen.getByText(t.text));
  await fireEvent.changeText(screen.getByLabelText(t.textField), 'Offline words');
  await fireEvent.press(screen.getByText(t.saveRead));
  expect(await screen.findByTestId('reader')).toBeTruthy();
  await fireEvent.press(screen.getByText(t.close));
  expect((await screen.findAllByText('Offline words')).length).toBeGreaterThan(0);
});

test('a second share can enter an already open app', async () => {
  const events = jest.mocked(Linking.addEventListener);
  events.mockClear();
  await renderRouter(routes);
  await screen.findByText(t.inboxTitle);
  const event = events.mock.calls.filter(([name]) => name === 'url').at(-1)?.[1];
  expect(event).toBeDefined();
  const link = 'https://stories.example.org/warm';
  jest.mocked(getSharedPayloads).mockReturnValueOnce([{ value: link, shareType: 'url' }]);
  await act(async () => event!({ url: 'allreader://expo-sharing' }));
  expect(
    (await screen.findByTestId('site', { includeHiddenElements: true })).props.source.uri,
  ).toBe(link);
});

test('a pasted link saves to Inbox and opens the reader without a share event', async () => {
  const url = 'https://stories.example.org/paste';
  jest.mocked(getStringAsync).mockResolvedValueOnce(url);
  await renderRouter(routes);
  await fireEvent.press(await screen.findByText(t.add));
  await fireEvent.press(screen.getByText(t.paste));
  expect(screen.getByLabelText(t.address).props.value).toBe(url);
  await fireEvent.press(screen.getByText(t.saveRead));
  const site = await screen.findByTestId('site', { includeHiddenElements: true });
  expect(site.props.source.uri).toBe(url);
  await fireEvent(site, 'message', {
    nativeEvent: {
      url: new URL(url).origin,
      data: JSON.stringify({ kind: 'snapshot', html: '<article>Marked</article>', url }),
    },
  });
  const parser = await screen.findByTestId('parser', { includeHiddenElements: true });
  await fireEvent(parser, 'message', {
    nativeEvent: {
      data: JSON.stringify({
        kind: 'article',
        html: '<p>Marked</p>',
        plainText: 'Marked',
        title: 'Saved from the clipboard',
        author: null,
        published: null,
        language: 'en',
        images: [],
      }),
    },
  });
  const reader = await screen.findByTestId('reader');
  await fireEvent(reader, 'message', {
    nativeEvent: { data: JSON.stringify({ kind: 'ready', length: 6 }) },
  });
  await fireEvent.press(screen.getByText(t.close));
  expect(await screen.findByText('Saved from the clipboard')).toBeTruthy();
});
test('a missing page origin and a lost browser process leave a way to retry', async () => {
  const url = 'https://stories.example.org/retry';
  jest.mocked(getSharedPayloads).mockReturnValueOnce([{ value: url, shareType: 'url' }]);
  await renderRouter(routes);
  const site = await screen.findByTestId('site', { includeHiddenElements: true });
  await fireEvent(site, 'message', {
    nativeEvent: {
      url: null,
      data: JSON.stringify({ kind: 'snapshot', html: '<article>Content</article>', url }),
    },
  });
  expect(await screen.findByText(t.pageHelp)).toBeTruthy();
  await fireEvent(screen.getByTestId('site'), 'renderProcessGone', {
    nativeEvent: { didCrash: true },
  });
  expect(await screen.findByText(t.loadFailed)).toBeTruthy();
  expect(screen.getByLabelText(t.address).props.value).toBe(url);
  await fireEvent.press(screen.getByText(t.saveRead));
  expect(await screen.findByTestId('site', { includeHiddenElements: true })).toBeTruthy();
});
