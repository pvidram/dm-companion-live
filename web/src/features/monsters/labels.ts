import { useTranslation } from 'react-i18next';

/** "Large · Monstrosity · CR 3", translated. */
export function useMonsterLine() {
  const { t } = useTranslation();
  return (monster: { type: string; sizes: readonly string[]; cr: string }) =>
    `${monster.sizes.map((size) => t(`srd.sizes.${size}`)).join('/')} · ${t(`srd.types.${monster.type}`)} · ${t('monsters.cr')} ${monster.cr}`;
}
