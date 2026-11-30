import { QueryClient } from '@tanstack/react-query';
import { providersKey, sessionKey } from '@/features/auth/session';
import { type Api, createApi } from '@/shared/api/client';
import { ApiError } from '@/shared/api/errors';

/** Client errors (4xx) are answers, not glitches: only server and network errors are retried. */
function retryServerErrors(failureCount: number, error: unknown): boolean {
  return failureCount < 2 && !(error instanceof ApiError && error.status < 500);
}

/** After any 401 the DM is signed out: forget everything but the session and the sign-in methods. */
export function signedOut(queryClient: QueryClient, api?: Api): void {
  api?.resetToken();
  queryClient.removeQueries({
    predicate: (query) => !['session', providersKey[0]].includes(String(query.queryKey[0])),
  });
  queryClient.setQueryData(sessionKey, null);
}

export function createAppContext() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: retryServerErrors, refetchOnWindowFocus: false, staleTime: 30_000 } },
  });
  const api: Api = createApi({ onUnauthorized: () => signedOut(queryClient, api) });
  return { queryClient, api };
}
