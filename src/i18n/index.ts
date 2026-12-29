import catalog from './languages.json';
import translations from './messages.json';

type Messages = typeof translations.en;
const locales: Record<string, Partial<Messages>> = translations;

export function messagesFor(locale: string): Messages {
  const language = locale.split('-')[0] ?? 'en';
  return { ...translations.en, ...locales[language], ...locales[locale] };
}

const locale = Intl.DateTimeFormat().resolvedOptions().locale;
const languageLists: Record<string, string[]> = catalog;
export const languages =
  languageLists[locale] ?? languageLists[locale.split('-')[0] ?? 'en'] ?? catalog.en;
export const t = messagesFor(locale);
