import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/shared/api/context';
import { unwrap } from '@/shared/api/errors';
import type { CharacterInput } from '@/shared/api/types';

export const tablesKey = ['tables'] as const;
export const tableKey = (id: string) => ['tables', id] as const;

export function useTables() {
  const api = useApi();
  return useQuery({ queryKey: tablesKey, queryFn: () => unwrap(api.GET('/api/tables')) });
}

export function useTable(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: tableKey(id),
    queryFn: () => unwrap(api.GET('/api/tables/{id}', { params: { path: { id } } })),
  });
}

export function useCreateTable() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => unwrap(api.POST('/api/tables', { body: { name } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey }),
  });
}

export function useRenameTable(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      unwrap(api.PUT('/api/tables/{id}', { params: { path: { id } }, body: { name } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey }),
  });
}

export function useDeleteTable() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE('/api/tables/{id}', { params: { path: { id } } })),
    // Only the list: invalidating the ['tables'] prefix would refetch the deleted table's mounted detail query (404).
    // The page navigates away first and then drops the detail query.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey, exact: true }),
  });
}

export function useAddCharacter(tableId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CharacterInput) =>
      unwrap(api.POST('/api/tables/{id}/characters', { params: { path: { id: tableId } }, body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey }),
  });
}

export function useUpdateCharacter(tableId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ characterId, body }: { characterId: string; body: CharacterInput }) =>
      unwrap(
        api.PUT('/api/tables/{id}/characters/{characterId}', {
          params: { path: { id: tableId, characterId } },
          body,
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey }),
  });
}

export function useRemoveCharacter(tableId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (characterId: string) =>
      unwrap(
        api.DELETE('/api/tables/{id}/characters/{characterId}', {
          params: { path: { id: tableId, characterId } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tablesKey }),
  });
}
