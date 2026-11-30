import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { FavoritesList } from './favorites-list';
import { type MonsterTab, MonsterTabs } from './monster-tabs';
import { SrdDetail } from './srd-detail';
import { SrdList } from './srd-list';

const TABS: readonly MonsterTab[] = ['srd', 'favorites'];

/** Tabs and list on the left, the selected monster on the right; on narrow screens one at a time. */
export function MonstersPage() {
  const { t } = useTranslation();
  const { slug } = useParams();
  const [params] = useSearchParams();
  const tab = TABS.find((value) => value === params.get('tab')) ?? 'srd';

  return (
    <section className="space-y-4">
      <h1 className="text-3xl text-primary">{t('monsters.title')}</h1>
      <MonsterTabs tabs={TABS} current={tab} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className={slug ? 'hidden md:block' : undefined}>
          {tab === 'srd' ? <SrdList /> : <FavoritesList />}
        </div>
        <div className={slug ? undefined : 'hidden md:block'}>
          {slug ? (
            <>
              <Link
                to={`/monsters?${params.toString()}`}
                className="mb-3 inline-block text-sm text-primary underline md:hidden"
              >
                {t('app.back')}
              </Link>
              <SrdDetail slug={slug} />
            </>
          ) : (
            <p className="text-muted-foreground">{t('monsters.selectMonster')}</p>
          )}
        </div>
      </div>
    </section>
  );
}
