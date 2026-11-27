import createClient, { type Client } from 'openapi-fetch';
import { createCsrfFetch } from './csrf';
import { ApiError, readProblemCode } from './errors';
import type { paths } from './schema';

export type Api = Client<paths> & {
  /** Forgets the antiforgery token (it is tied to the session that is ending). */
  resetToken: () => void;
};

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

  const csrfFetch = createCsrfFetch({ fetchToken, onUnauthorized });
  const client = createClient<paths>({ baseUrl, credentials: 'same-origin', fetch: csrfFetch });
  return Object.assign(client, { resetToken: csrfFetch.resetToken });
}
