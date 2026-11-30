import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/shared/ui/cn';

export type MonsterTab = 'srd' | 'favorites' | 'templates';

/** Tabs are links: the selected tab lives in the URL (`?tab=`). */
export function MonsterTabs({ tabs, current }: { tabs: readonly MonsterTab[]; current: MonsterTab }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('monsters.title')} className="flex gap-4 border-b border-border">
      {tabs.map((tab) => (
        <Link
          key={tab}
          to={`/monsters?tab=${tab}`}
          aria-current={tab === current ? 'page' : undefined}
          className={cn(
            'border-b-2 border-transparent px-1 pb-2',
            tab === current && 'border-primary font-medium text-primary',
          )}
        >
          {t(`monsters.tabs.${tab}`)}
        </Link>
      ))}
    </nav>
  );
}
