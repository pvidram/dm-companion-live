import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useLanguage } from '@/shared/i18n/use-language';
import { QueryState } from '@/shared/ui/query-state';
import { useFavorites } from './api';
import { useMonsterLine } from './labels';

export function FavoritesList() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const line = useMonsterLine();
  const favorites = useFavorites(lang);
  return (
    <QueryState query={favorites}>
      {(items) =>
        items.length === 0 ? (
          <p className="text-muted-foreground">{t('monsters.noFavorites')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border bg-card">
            {items.map((monster) => (
              <li key={monster.slug}>
                <Link
                  to={{ pathname: `/monsters/srd/${monster.slug}`, search: 'tab=favorites' }}
                  className="block px-3 py-2 hover:bg-accent"
                >
                  <span className="block font-medium text-primary">{monster.name}</span>
                  <span className="block text-xs text-muted-foreground">{line(monster)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )
      }
    </QueryState>
  );
}
