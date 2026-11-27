import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <p className="text-lg">{t('common.notFound')}</p>
      <Link to="/" className="text-primary underline">
        {t('common.home')}
      </Link>
    </main>
  );
}
