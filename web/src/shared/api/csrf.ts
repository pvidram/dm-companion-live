import { ApiError, readProblemCode } from './errors';

export const CSRF_HEADER = 'X-CSRF-TOKEN';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface CsrfFetchOptions {
  /** Gets a request token from `GET /api/auth/antiforgery`. */
  fetchToken: () => Promise<string>;
  /** Called on any 401: the DM session is gone. */
  onUnauthorized: () => void;
  fetch?: (request: Request) => Promise<Response>;
}

/**
 * A fetch for openapi-fetch that adds the antiforgery token to state-changing `/api` requests. When
 * the API rejects the token (`code: "Antiforgery"`, e.g. after signing in again) it fetches a new
 * token and retries once.
 */
export function createCsrfFetch({ fetchToken, onUnauthorized, fetch }: CsrfFetchOptions) {
  const send = fetch ?? ((request: Request) => globalThis.fetch(request));
  let token: Promise<string> | null = null;

  const currentToken = () =>
    (token ??= fetchToken().catch((error: unknown) => {
      token = null;
      throw error;
    }));

  const needsToken = (request: Request) =>
    UNSAFE_METHODS.has(request.method) && new URL(request.url).pathname.startsWith('/api/');

  async function attempt(request: Request, retried: boolean): Promise<Response> {
    const outgoing = request.clone();
    if (needsToken(request)) {
      try {
        outgoing.headers.set(CSRF_HEADER, await currentToken());
      } catch (error) {
        // The session is gone before the request could even be sent.
        if (error instanceof ApiError && error.status === 401) {
          onUnauthorized();
        }

        throw error;
      }
    }

    const response = await send(outgoing);
    if (response.status === 401) {
      token = null;
      onUnauthorized();
      return response;
    }

    if (
      !retried &&
      response.status === 400 &&
      needsToken(request) &&
      (await readProblemCode(response)) === 'Antiforgery'
    ) {
      token = null;
      return attempt(request, true);
    }

    return response;
  }

  return Object.assign((request: Request) => attempt(request, false), {
    /** Forgets the cached token, e.g. after signing out: the next unsafe request fetches a new one. */
    resetToken: () => {
      token = null;
    },
  });
}
