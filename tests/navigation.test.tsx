import { Alert } from 'react-native';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { openDatabaseAsync } from 'expo-sqlite';
import Root from '../app/_layout';
import Library from '../app/index';
import Vocabulary from '../app/vocabulary';
import Settings from '../app/settings';
import { messagesFor, t } from '@/i18n';
import { openTestDb } from './database';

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
  expect(screen.getByText(t.laterTitle)).toBeTruthy();
  await fireEvent.press(screen.getByText(t.archive));
  expect(screen.getByText(t.archiveTitle)).toBeTruthy();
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
