import createClient, { type Client } from 'openapi-fetch';
import { createCsrfFetch } from './csrf';
import { ApiError, readProblemCode } from './errors';
import type { paths } from './schema';

export type Api = Client<paths>;

export interface ApiOptions {
  onUnauthorized: () => void;
  baseUrl?: string;
}

/** A typed client for the API on the same origin, with antiforgery handling. */
export function createApi({ onUnauthorized, baseUrl = window.location.origin }: ApiOptions): Api {
  const fetchToken = async () => {
    const response = await fetch(new URL('/api/auth/antiforgery', baseUrl), { credentials: 'same-origin' });
    if (!response.ok) {
      throw new ApiError(response.status, await readProblemCode(response));
    }

    const body = (await response.json()) as { token: string };
    return body.token;
  };

  return createClient<paths>({
    baseUrl,
    credentials: 'same-origin',
    fetch: createCsrfFetch({ fetchToken, onUnauthorized }),
  });
}
