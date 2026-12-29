import { t } from '@/i18n';
import type { ErrorCode } from './providers';

export function errorText(code: ErrorCode) {
  const messages: Record<ErrorCode, string> = {
    key: t.aiKeyError,
    credit: t.aiCredit,
    rate: t.aiRate,
    offline: t.aiOffline,
    timeout: t.aiTimeout,
    malformed: t.aiMalformed,
    config: t.aiConfigError,
    service: t.aiService,
    storage: t.aiStorage,
  };
  return messages[code] ?? t.aiService;
}
