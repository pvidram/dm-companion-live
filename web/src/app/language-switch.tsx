import { useTranslation } from 'react-i18next';

export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  return (
    <select
      aria-label={t('app.language')}
      value={i18n.resolvedLanguage}
      onChange={(event) => void i18n.changeLanguage(event.target.value)}
      className="rounded-md border border-input bg-card px-2 py-1 text-sm"
    >
      <option value="en">English</option>
      <option value="es">Español</option>
    </select>
  );
}
