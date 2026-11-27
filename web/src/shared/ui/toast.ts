import { toast } from 'sonner';
import { errorMessageKey } from '@/shared/api/errors';
import { i18n } from '@/shared/i18n';

/** A toast for errors that have no form to show them in; offers "Retry" when given. */
export function notifyError(error: unknown, retry?: () => void): void {
  toast.error(
    i18n.t(errorMessageKey(error)),
    retry ? { action: { label: i18n.t('errors.retry'), onClick: retry } } : undefined,
  );
}
