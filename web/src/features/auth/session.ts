import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useApi } from '@/shared/api/context';
import { ApiError, readProblemCode, unwrap } from '@/shared/api/errors';
import type { Me } from '@/shared/api/types';
import { notifyError } from '@/shared/ui/toast';

export const sessionKey = ['session'] as const;

/** The signed-in DM, or `null` when signed out (`/api/auth/me` answers 401). */
export function useSession({ enabled = true }: { enabled?: boolean } = {}) {
  const api = useApi();
  return useQuery({
    queryKey: sessionKey,
    enabled,
    staleTime: Infinity,
    queryFn: async (): Promise<Me | null> => {
      const { data, response } = await api.GET('/api/auth/me');
      if (response.status === 401) {
        return null;
      }

      if (!response.ok || !data) {
        throw new ApiError(response.status, null);
      }

      return data;
    },
  });
}

/** About 60 s of retries before the landing page admits the server cannot be reached (tests shorten it). */
export const healthPolicy = { retries: 60, delayMs: 1000 };

/** Resolves once `/health` answers: a scaled-to-zero server can take a while to wake up. */
export function useServerHealth() {
  return useQuery({
    queryKey: ['health'],
    staleTime: Infinity,
    retry: healthPolicy.retries,
    retryDelay: healthPolicy.delayMs,
    queryFn: async () => {
      const response = await fetch(new URL('/health', window.location.origin));
      if (!response.ok) {
        throw new ApiError(response.status, null);
      }

      return true;
    },
  });
}

/** Development only: `/dev/login` exists only in Development and test environments. */
export function useDevSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<Me> => {
      const response = await fetch(new URL('/dev/login', window.location.origin), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'DM (dev)' }),
      });
      if (!response.ok) {
        throw new ApiError(response.status, await readProblemCode(response));
      }

      return (await response.json()) as Me;
    },
    onSuccess: (me) => queryClient.setQueryData(sessionKey, me),
  });
}

export function useSignOut() {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const clearLocalSession = () => {
    api.resetToken();
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'health' });
    queryClient.setQueryData(sessionKey, null);
    void navigate('/');
  };
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/auth/logout')),
    onSuccess: () => clearLocalSession(),
    // A 401 means the cookie is already dead. Any other failure leaves it alive on the server, so the UI must not
    // pretend the DM signed out.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        clearLocalSession();
      } else {
        notifyError(error);
      }
    },
  });
}
