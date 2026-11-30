import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/shared/api/context';
import { unwrap } from '@/shared/api/errors';
import type { TemplateInput } from '@/shared/api/types';
import type { Language } from '@/shared/i18n';

export const templatesKey = ['templates'] as const;
export const templateKey = (id: string) => ['templates', id] as const;

export function useTemplates() {
  const api = useApi();
  return useQuery({ queryKey: templatesKey, queryFn: () => unwrap(api.GET('/api/monsters/templates')) });
}

export function useTemplate(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: templateKey(id),
    queryFn: () => unwrap(api.GET('/api/monsters/templates/{id}', { params: { path: { id } } })),
  });
}

export function useCreateTemplate() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TemplateInput) => unwrap(api.POST('/api/monsters/templates', { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesKey }),
  });
}

export function useUpdateTemplate(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TemplateInput) =>
      unwrap(api.PUT('/api/monsters/templates/{id}', { params: { path: { id } }, body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesKey }),
  });
}

export function useDeleteTemplate() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE('/api/monsters/templates/{id}', { params: { path: { id } } })),
    // Only the list: invalidating the ['templates'] prefix would refetch the deleted template's mounted detail
    // query (404). The page navigates away first and then drops the detail query.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesKey, exact: true }),
  });
}

/** A new template with the SRD monster's name (in the UI language) and numbers. */
export function useCopyToTemplate() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, lang }: { slug: string; lang: Language }) =>
      unwrap(
        api.POST('/api/monsters/templates/from-srd/{slug}', { params: { path: { slug }, query: { lang } } }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesKey }),
  });
}
