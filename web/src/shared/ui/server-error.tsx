import { useTranslation } from 'react-i18next';
import { errorMessageKey } from '@/shared/api/errors';

/** The translated message of a failed mutation, shown next to its form. */
export function ServerError({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) {
    return null;
  }

  return (
    <p role="alert" className="text-sm text-destructive">
      {t(errorMessageKey(error))}
    </p>
  );
}
