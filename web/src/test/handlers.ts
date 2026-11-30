import { http, HttpResponse } from 'msw';
import { onTestFinished } from 'vitest';
import type { Me } from '@/shared/api/types';
import { server } from './server';

export const me: Me = { id: '11111111-1111-1111-1111-111111111111', displayName: 'Ana' };

export const defaultHandlers = [
  http.get('/api/auth/providers', () => HttpResponse.json({ google: true, dev: true })),
  http.get('/api/auth/me', () => HttpResponse.json(me)),
  http.get('/api/auth/antiforgery', () => HttpResponse.json({ token: 'token-1' })),
  http.get('/api/tables', () => HttpResponse.json([])),
];

/** A ProblemDetails answer like the API's. */
export function problem(status: number, code: string) {
  return HttpResponse.json(
    { title: code, status, code },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

/** Every request the app sends during the current test (cloned, so bodies can be read). */
export function recordRequests(): Request[] {
  const requests: Request[] = [];
  const listener = ({ request }: { request: Request }) => {
    requests.push(request.clone());
  };
  server.events.on('request:start', listener);
  onTestFinished(() => {
    server.events.removeListener('request:start', listener);
  });
  return requests;
}
