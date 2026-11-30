import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/shared/api/context';
import { unwrap } from '@/shared/api/errors';
import type { Language } from '@/shared/i18n';
import { notifyError } from '@/shared/ui/toast';

export const PAGE_SIZE = 20;

export const srdKeys = {
  all: ['srd'] as const,
  search: (q: string, lang: Language, page: number) => ['srd', 'search', q, lang, page] as const,
  monster: (slug: string, lang: Language) => ['srd', 'monster', slug, lang] as const,
};

export const favoritesKey = (lang: Language) => ['favorites', lang] as const;

export function useSrdSearch(q: string, lang: Language, page: number) {
  const api = useApi();
  return useQuery({
    queryKey: srdKeys.search(q, lang, page),
    queryFn: () =>
      unwrap(api.GET('/api/srd/monsters', { params: { query: { q: q || undefined, lang, page } } })),
    placeholderData: keepPreviousData,
  });
}

export function useSrdMonster(slug: string, lang: Language) {
  const api = useApi();
  return useQuery({
    queryKey: srdKeys.monster(slug, lang),
    queryFn: () =>
      unwrap(api.GET('/api/srd/monsters/{slug}', { params: { path: { slug }, query: { lang } } })),
  });
}

export function useFavorites(lang: Language) {
  const api = useApi();
  return useQuery({
    queryKey: favoritesKey(lang),
    queryFn: () => unwrap(api.GET('/api/monsters/favorites', { params: { query: { lang } } })),
  });
}

/**
 * Optimistic toggle: while the request is in flight the button shows the requested state
 * (`variables`); on error it falls back to the server's state and a toast explains why.
 */
export function useToggleFavorite(slug: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (favorite: boolean) =>
      favorite
        ? unwrap(api.PUT('/api/monsters/favorites/{slug}', { params: { path: { slug } } }))
        : unwrap(api.DELETE('/api/monsters/favorites/{slug}', { params: { path: { slug } } })),
    onError: (error) => notifyError(error),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: srdKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['favorites'] }),
      ]),
  });
}
