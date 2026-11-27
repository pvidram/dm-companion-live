import { describe, expect, it, vi } from 'vitest';
import { CSRF_HEADER, createCsrfFetch } from './csrf';
import { ApiError } from './errors';

const antiforgeryProblem = () =>
  new Response(JSON.stringify({ code: 'Antiforgery' }), {
    status: 400,
    headers: { 'Content-Type': 'application/problem+json' },
  });

function setup(responses: Array<() => Response>, tokens = ['first', 'second']) {
  const seen: Request[] = [];
  const fetchToken = vi.fn(async () => tokens.shift() ?? 'none');
  const onUnauthorized = vi.fn();
  const csrfFetch = createCsrfFetch({
    fetchToken,
    onUnauthorized,
    fetch: async (request) => {
      seen.push(request);
      return (responses.shift() ?? (() => new Response(null, { status: 204 })))();
    },
  });
  return { seen, fetchToken, onUnauthorized, csrfFetch };
}

describe('createCsrfFetch', () => {
  it('sends the token on unsafe /api requests only', async () => {
    const { seen, csrfFetch } = setup([]);

    await csrfFetch(new Request('http://localhost/api/tables', { method: 'POST', body: '{}' }));
    await csrfFetch(new Request('http://localhost/api/tables'));
    await csrfFetch(new Request('http://localhost/dev/login', { method: 'POST', body: '{}' }));

    expect(seen.map((r) => r.headers.get(CSRF_HEADER))).toEqual(['first', null, null]);
  });

  it('fetches a new token and retries once when the token is rejected', async () => {
    const { seen, fetchToken, csrfFetch } = setup([
      antiforgeryProblem,
      () => new Response(null, { status: 201 }),
    ]);

    const response = await csrfFetch(
      new Request('http://localhost/api/tables', { method: 'POST', body: '{"a":1}' }),
    );

    expect(response.status).toBe(201);
    expect(fetchToken).toHaveBeenCalledTimes(2);
    expect(seen.map((r) => r.headers.get(CSRF_HEADER))).toEqual(['first', 'second']);
    expect(await seen[1]!.text()).toBe('{"a":1}');
  });

  it('gives up after one retry', async () => {
    const { seen, csrfFetch } = setup([antiforgeryProblem, antiforgeryProblem]);

    const response = await csrfFetch(new Request('http://localhost/api/tables', { method: 'DELETE' }));

    expect(response.status).toBe(400);
    expect(seen).toHaveLength(2);
  });

  it('reports a 401 and forgets the token', async () => {
    const { fetchToken, onUnauthorized, csrfFetch } = setup([
      () => new Response(null, { status: 401 }),
      () => new Response(null, { status: 204 }),
    ]);

    await csrfFetch(new Request('http://localhost/api/tables', { method: 'POST', body: '{}' }));
    await csrfFetch(new Request('http://localhost/api/tables', { method: 'POST', body: '{}' }));

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetchToken).toHaveBeenCalledTimes(2);
  });

  it('fetches a new token after resetToken()', async () => {
    const { seen, fetchToken, csrfFetch } = setup([]);

    await csrfFetch(new Request('http://localhost/api/tables', { method: 'POST', body: '{}' }));
    csrfFetch.resetToken();
    await csrfFetch(new Request('http://localhost/api/tables', { method: 'POST', body: '{}' }));

    expect(fetchToken).toHaveBeenCalledTimes(2);
    expect(seen.map((r) => r.headers.get(CSRF_HEADER))).toEqual(['first', 'second']);
  });

  it('reports a 401 from the token fetch and does not send the request', async () => {
    const { seen, fetchToken, onUnauthorized, csrfFetch } = setup([]);
    fetchToken.mockRejectedValueOnce(new ApiError(401, null));

    await expect(
      csrfFetch(new Request('http://localhost/api/tables', { method: 'POST', body: '{}' })),
    ).rejects.toEqual(new ApiError(401, null));

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(seen).toHaveLength(0);
  });
});
