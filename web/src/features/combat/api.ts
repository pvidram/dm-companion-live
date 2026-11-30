import { useMutation, useQueryClient } from '@tanstack/react-query';
import { tableKey } from '@/features/tables/api';
import { useApi } from '@/shared/api/context';
import { unwrap } from '@/shared/api/errors';

/** Starts a combat for the table: `201 { sessionId, joinCode }`, or 409 `SessionAlreadyActive`. */
export function useStartCombat(tableId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/tables/{tableId}/sessions', { params: { path: { tableId } } })),
    // Either way the table page must learn which session is live: after a 409 another tab started one.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: tableKey(tableId) });
    },
  });
}
