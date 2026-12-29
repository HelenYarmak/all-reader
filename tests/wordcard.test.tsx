import { Alert, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { setStringAsync } from 'expo-clipboard';
import { translateTap } from '@/core/ai/translate';
import { errorText } from '@/core/ai/messages';
import {
  failTap,
  finishTap,
  listWords,
  readArticle,
  rememberTap,
  saveArticle,
} from '@/core/db/articles';
import { migrate } from '@/core/db/migrations';
import { pastedArticle } from '@/core/extractor/content';
import { literal } from '@/core/extractor/offline';
import { ReaderScreen } from '@/features/reader/ReaderScreen';
import { t } from '@/i18n';
import { palettes } from '@/ui/theme';
import { openTestDb } from './database';

const mockInject = jest.fn();
jest.mock('react-native-webview', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    WebView: function MockView({ ref, ...props }: { ref: React.Ref<unknown> }) {
      React.useImperativeHandle(ref, () => ({ injectJavaScript: mockInject }));
      return React.createElement('WebView', props);
    },
  };
});
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => process.getBuiltinModule('node:crypto').randomUUID(),
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@/core/ai/translate', () => ({ translateTap: jest.fn() }));
jest.mock('@/ui/AppState', () => ({ useReader: () => mockReader }));

let fixture: ReturnType<typeof openTestDb>;
let mockReader: {
  db: ReturnType<typeof openTestDb>['db'];
  colors: typeof palettes.dark;
  refresh: () => Promise<void>;
};
const sentence = 'Two bright stars.';
const tap = { kind: 'tap', start: 4, surface: 'bright stars', sentence, link: null };
const translate = jest.mocked(translateTap);
const configure = jest.fn();
function message(data: object) {
  return fireEvent(screen.getByTestId('reader'), 'message', {
    nativeEvent: { data: JSON.stringify(data) },
  });
}
beforeEach(async () => {
  jest.clearAllMocks();
  fixture = openTestDb();
  mockReader = { db: fixture.db, colors: palettes.dark, refresh: async () => {} };
  await migrate(fixture.db);
  await saveArticle(fixture.db, 'a', null, pastedArticle(sentence, 'Sky')!, []);
  translate.mockReset().mockImplementation(async (db, article, word) => {
    const saved = await rememberTap(db, article, word);
    return finishTap(db, saved.id, 'en', 'French', {
      lemma: 'bright star',
      translation: 'étoiles brillantes',
      note: 'Une étoile qui brille.',
    });
  });
  await render(<ReaderScreen id="a" configure={configure} replace={jest.fn()} close={jest.fn()} />);
  await screen.findByTestId('reader');
  await message({ kind: 'ready', length: sentence.length });
});
afterEach(() => fixture.sql.close());

test('a saved failure offers setup and retry, then the phrase can be copied, edited and marked known', async () => {
  translate.mockImplementationOnce(async (db, article, word) => {
    const saved = await rememberTap(db, article, word);
    return failTap(db, saved.id, 'key');
  });
  await message(tap);
  expect(await screen.findByText(errorText('key'))).toBeTruthy();
  await fireEvent.press(screen.getByText(t.configureAI));
  expect(configure).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByText(t.retry));
  expect(await screen.findByText('étoiles brillantes')).toBeTruthy();
  expect(translate.mock.calls[1]?.[3]).toBe(true);
  expect(screen.getByText(/bright star$/)).toBeTruthy();
  expect(screen.getByText('Une étoile qui brille.')).toBeTruthy();
  expect(screen.getByText(sentence)).toBeTruthy();
  await fireEvent.press(screen.getByText(t.copyTranslation));
  expect(setStringAsync).toHaveBeenCalledWith('étoiles brillantes');
  await fireEvent.press(screen.getByText(t.known));
  await fireEvent.press(screen.getByText(t.editWord));
  await fireEvent.changeText(screen.getByLabelText(t.wordTranslation), 'étoiles lumineuses');
  await fireEvent.changeText(screen.getByLabelText(t.wordNote), 'Night sky');
  await fireEvent.press(screen.getByText(t.save));
  expect(await screen.findByText('Night sky')).toBeTruthy();
  expect((await listWords(fixture.db))[0]).toMatchObject({
    user_note: 'Night sky',
    translation: 'étoiles lumineuses',
    status: 'known',
    note: 'Une étoile qui brille.',
  });
});
test('native selection actions pass only escaped text to the reader and deletion removes the targeted mark', async () => {
  const web = screen.getByTestId('reader');
  expect(web.props.menuItems).toEqual([
    { key: 'translate', label: t.translate },
    { key: 'copy', label: t.copy },
  ]);
  const selected = 'He said "yes" </script>';
  await fireEvent(web, 'customMenuSelection', {
    nativeEvent: { key: 'translate', selectedText: selected },
  });
  expect(mockInject).toHaveBeenCalledWith(
    'window.translateSelection(' + literal(selected) + ');true;',
  );
  expect(translate).not.toHaveBeenCalled();
  await fireEvent(web, 'customMenuSelection', {
    nativeEvent: { key: 'copy', selectedText: tap.surface },
  });
  expect(setStringAsync).toHaveBeenCalledWith(tap.surface);
  await message(tap);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  try {
    await fireEvent.press(await screen.findByText(t.removeWord));
    expect((await readArticle(fixture.db, 'a')).marks).toHaveLength(1);
    const confirm = alert.mock.calls[0]?.[2]?.find((button) => button.style === 'destructive');
    await act(async () => {
      confirm?.onPress?.();
    });
    await waitFor(() =>
      expect(mockInject).toHaveBeenCalledWith('window.removeMark(4,"bright stars");true;'),
    );
    expect(await listWords(fixture.db)).toEqual([]);
    expect((await readArticle(fixture.db, 'a')).marks).toHaveLength(0);
    expect(screen.queryByText(t.removeWord)).toBeNull();
  } finally {
    alert.mockRestore();
  }
});

test('closing a loading card saves the eventual translation without reopening the card', async () => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const lookup = translate.getMockImplementation()!;
  translate.mockImplementationOnce(async (...args) => {
    await waiting;
    return lookup(...args);
  });
  await message(tap);
  expect(screen.getByText(t.translating)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(t.closeWord));
  expect(mockInject).toHaveBeenCalledWith('window.clearReaderSelection();true;');
  await act(async () => {
    release();
    await translate.mock.results[0]?.value;
  });
  expect(screen.queryByText('étoiles brillantes')).toBeNull();
  expect((await listWords(fixture.db))[0]?.translation).toBe('étoiles brillantes');
});

test('alternating the toolbar and hint overlays keeps the reader and its viewport stable', async () => {
  const viewport = screen.getByTestId('reader-viewport');
  const layout = StyleSheet.flatten(viewport.props.style);
  expect(layout).toMatchObject({ flex: 1 });
  const web = within(viewport).getByTestId('reader');
  const source = web.props.source;
  mockInject.mockClear();

  for (const show of [false, true, false, true]) {
    await message({ kind: 'bar', show, progress: show ? 0.3 : 0.5 });
    const current = screen.getByTestId('reader-viewport');
    expect(current).toBe(viewport);
    expect(StyleSheet.flatten(current.props.style)).toEqual(layout);
    const view = within(current);
    const reader = view.getByTestId('reader');
    expect(reader).toBe(web);
    expect(reader.props.source).toBe(source);
    if (show) {
      const toolbar = view.getByTestId('reader-toolbar');
      const hint = view.getByTestId('reader-hint');
      expect(StyleSheet.flatten(toolbar.props.style)).toMatchObject({
        position: 'absolute',
        top: expect.any(Number),
      });
      const hintStyle = StyleSheet.flatten(hint.props.style);
      expect(hintStyle).toMatchObject({ position: 'absolute', bottom: expect.any(Number) });
      expect(hint.props.pointerEvents ?? hintStyle.pointerEvents).toBe('none');
    } else {
      expect(screen.queryByTestId('reader-toolbar')).toBeNull();
      expect(screen.queryByTestId('reader-hint')).toBeNull();
    }
  }
  expect(mockInject).not.toHaveBeenCalled();
});

test('toolbar visibility messages never overwrite a saved reading offset', async () => {
  await message({ kind: 'bar', show: false, progress: 0.6 });
  await message({ kind: 'position', offset: 421, progress: 0.625 });
  await message({ kind: 'bar', show: true, progress: 0.5 });
  const { article } = await readArticle(fixture.db, 'a');
  expect(article).toMatchObject({ reading_offset: 421, progress: 0.625 });
});
