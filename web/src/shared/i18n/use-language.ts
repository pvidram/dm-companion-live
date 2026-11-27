import { useTranslation } from 'react-i18next';
import type { Language } from './index';

/** The UI language, also sent to the API as `lang` for SRD names and stat blocks. */
export function useLanguage(): Language {
  const { i18n } = useTranslation();
  return i18n.resolvedLanguage === 'es' ? 'es' : 'en';
}
