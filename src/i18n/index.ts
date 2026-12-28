import translations from './messages.json';

type Messages = typeof translations.en;
const locales: Record<string, Partial<Messages>> = translations;

export function messagesFor(locale: string): Messages {
  const language = locale.split('-')[0] ?? 'en';
  return { ...translations.en, ...locales[language], ...locales[locale] };
}

export const t = messagesFor(Intl.DateTimeFormat().resolvedOptions().locale);
