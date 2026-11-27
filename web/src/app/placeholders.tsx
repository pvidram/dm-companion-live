import { useTranslation } from 'react-i18next';

export function TablesPlaceholder() {
  const { t } = useTranslation();
  return <h1 className="text-3xl text-primary">{t('tables.title')}</h1>;
}

export function MonstersPlaceholder() {
  const { t } = useTranslation();
  return <h1 className="text-3xl text-primary">{t('monsters.title')}</h1>;
}
