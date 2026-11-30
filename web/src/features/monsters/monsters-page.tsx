import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import { FavoritesList } from './favorites-list';
import { type MonsterTab, MonsterTabs } from './monster-tabs';
import { SrdDetail } from './srd-detail';
import { SrdList } from './srd-list';
import { TemplateDetail } from './template-detail';
import { TemplatesList } from './templates-list';

const TABS: readonly MonsterTab[] = ['srd', 'favorites', 'templates'];

/** Tabs and list on the left, the selected monster on the right; on narrow screens one at a time. */
export function MonstersPage() {
  const { t } = useTranslation();
  const { slug, id } = useParams();
  const [params] = useSearchParams();
  const tab = TABS.find((value) => value === params.get('tab')) ?? (id ? 'templates' : 'srd');
  const hasDetail = Boolean(slug ?? id);

  return (
    <section className="space-y-4">
      <h1 className="text-3xl text-primary">{t('monsters.title')}</h1>
      <MonsterTabs tabs={TABS} current={tab} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className={hasDetail ? 'hidden md:block' : undefined}>
          {tab === 'srd' ? <SrdList /> : tab === 'favorites' ? <FavoritesList /> : <TemplatesList />}
        </div>
        <div className={hasDetail ? undefined : 'hidden md:block'}>
          {hasDetail ? (
            <>
              <Link
                to={`/monsters?${params.toString()}`}
                className="mb-3 inline-block text-sm text-primary underline md:hidden"
              >
                {t('app.back')}
              </Link>
              {slug ? <SrdDetail slug={slug} /> : <TemplateDetail id={id ?? 'new'} />}
            </>
          ) : (
            <p className="text-muted-foreground">{t('monsters.selectMonster')}</p>
          )}
        </div>
      </div>
    </section>
  );
}
