import { useMutation } from '@tanstack/react-query';
import { ApiError, readProblemCode } from '@/shared/api/errors';
import type { JoinRequest, JoinResponse } from '@/shared/api/types';

/**
 * Joins a combat as a guest. A plain `fetch`, not the shared client: that client fetches an antiforgery token
 * before every `/api` POST, the token endpoint is DM-only, and the join is anonymous. Errors are `ApiError`s so
 * they map to messages like every other failure.
 */
export async function joinSession(
  code: string,
  name: string,
  baseUrl: string = window.location.origin,
): Promise<JoinResponse> {
  const body: JoinRequest = { name };
  const response = await fetch(new URL(`/api/sessions/${encodeURIComponent(code)}/join`, baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new ApiError(response.status, await readProblemCode(response));
  }

  return (await response.json()) as JoinResponse;
}

export function useJoinSession() {
  return useMutation({
    mutationFn: ({ code, name }: { code: string; name: string }) => joinSession(code, name),
  });
}
