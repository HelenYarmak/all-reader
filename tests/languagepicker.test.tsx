import { fireEvent, render, screen } from '@testing-library/react-native';
import { LanguagePicker } from '@/features/settings/LanguagePicker';
import { languages, t } from '@/i18n';

jest.mock('@/ui/AppState', () => {
  const { palettes } = jest.requireActual<typeof import('@/ui/theme')>('@/ui/theme');
  return { useReader: () => ({ colors: palettes.dark }) };
});

const change = jest.fn();
const close = jest.fn();
const search = (text: string) =>
  fireEvent.changeText(screen.getByLabelText(t.searchLanguages), text);
const customLabel = (language: string) => t.useLanguage.replace('{language}', language);

beforeEach(() => {
  jest.clearAllMocks();
});

test('the selected language is pinned and checked, with separate Chinese choices and an explicit close action', async () => {
  await render(<LanguagePicker value="Ukrainian" onChange={change} onClose={close} />);
  expect(screen.getAllByRole('radio')[0]).toBe(
    screen.getByRole('radio', { name: 'Ukrainian', checked: true }),
  );
  expect(languages).toEqual(
    expect.arrayContaining([
      'Ukrainian',
      'Russian',
      'English',
      'Polish',
      'Spanish',
      'French',
      'German',
    ]),
  );
  expect(new Set(languages).size).toBe(languages.length);
  await search('chinese');
  expect(screen.getByText('Chinese (Simplified)')).toBeTruthy();
  expect(screen.getByText('Chinese (Traditional)')).toBeTruthy();
  expect(screen.queryByText('Ukrainian')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: t.close }));
  expect(close).toHaveBeenCalledTimes(1);
  expect(change).not.toHaveBeenCalled();
});

test('searching ignores case and whitespace and offers a single canonical option for an exact match', async () => {
  await render(<LanguagePicker value="English" onChange={change} onClose={close} />);
  await search('  PoLiSh ');
  expect(screen.queryByText(customLabel('PoLiSh'))).toBeNull();
  await fireEvent.press(screen.getByRole('radio', { name: 'Polish' }));
  expect(change).toHaveBeenCalledTimes(1);
  expect(change).toHaveBeenCalledWith('Polish');
  expect(close).not.toHaveBeenCalled();
});

test.each(['es-419', 'zh_Hant_HK', 'Українська', 'Old Norse'])(
  'custom target %s is preserved and requires an explicit action',
  async (language) => {
    await render(<LanguagePicker value="pt-BR" onChange={change} onClose={close} />);
    expect(screen.getByRole('radio', { name: 'pt-BR', checked: true })).toBeTruthy();
    await search(' ' + language + ' ');
    expect(change).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText(customLabel(language)));
    expect(change).toHaveBeenCalledWith(language);
  },
);

test('control characters and credentials cannot become a custom translation language', async () => {
  await render(<LanguagePicker value="English" onChange={change} onClose={close} />);
  for (const unsafe of [
    'Old\nNorse',
    'Old\u0000Norse',
    '\u202ePolish',
    'sk-proj-syntheticapikey',
    'sk-abcdefghijklmnop',
    'Bearer abcdefghijklmnop',
    'https://server.example',
  ]) {
    await search(unsafe);
    expect(screen.queryByText(customLabel(unsafe))).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  }
  expect(change).not.toHaveBeenCalled();
});
