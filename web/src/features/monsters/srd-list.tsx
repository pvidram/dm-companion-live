import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { useLanguage } from '@/shared/i18n/use-language';
import { Input } from '@/shared/ui/input';
import { QueryState } from '@/shared/ui/query-state';
import { PAGE_SIZE, useSrdSearch } from './api';
import { useMonsterLine } from './labels';

const SEARCH_DELAY_MS = 250;

export function SrdList() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const line = useMonsterLine();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1);
  const [text, setText] = useState(q);
  const debounced = useDebouncedValue(text, SEARCH_DELAY_MS).trim();

  useEffect(() => {
    if (debounced === q) {
      return;
    }

    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (debounced) {
          next.set('q', debounced);
        } else {
          next.delete('q');
        }

        next.delete('page');
        return next;
      },
      { replace: true },
    );
  }, [debounced, q, setParams]);

  const search = useSrdSearch(q, lang, page);

  return (
    <div className="space-y-3">
      <Input
        type="search"
        aria-label={t('monsters.search')}
        placeholder={t('monsters.search')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <QueryState query={search}>
        {(result) =>
          result.items.length === 0 ? (
            <p className="text-muted-foreground">{t('monsters.noResults')}</p>
          ) : (
            <>
              <ul className="divide-y divide-border rounded-md border border-border bg-card">
                {result.items.map((monster) => (
                  <li key={monster.slug}>
                    <Link
                      to={{ pathname: `/monsters/srd/${monster.slug}`, search: params.toString() }}
                      className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-accent"
                    >
                      <span>
                        <span className="block font-medium text-primary">{monster.name}</span>
                        <span className="block text-xs text-muted-foreground">{line(monster)}</span>
                      </span>
                      <span className="text-right text-xs">
                        {`${t('monsters.ac')} ${monster.ac} · ${t('monsters.hp')} ${monster.hpAverage}`}
                        {monster.isFavorite ? <span aria-hidden> ★</span> : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Pager page={result.page} total={result.total} />
            </>
          )
        }
      </QueryState>
    </div>
  );
}

function Pager({ page, total }: { page: number; total: number }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages === 1) {
    return null;
  }

  const linkTo = (target: number) => {
    const next = new URLSearchParams(params);
    if (target === 1) {
      next.delete('page');
    } else {
      next.set('page', String(target));
    }

    return `?${next.toString()}`;
  };

  return (
    <nav aria-label={t('monsters.pages')} className="flex items-center justify-between text-sm">
      {page > 1 ? (
        <Link to={linkTo(page - 1)} className="text-primary underline">
          {t('monsters.previous')}
        </Link>
      ) : (
        <span />
      )}
      <span>{t('monsters.page', { page, pages })}</span>
      {page < pages ? (
        <Link to={linkTo(page + 1)} className="text-primary underline">
          {t('monsters.next')}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
