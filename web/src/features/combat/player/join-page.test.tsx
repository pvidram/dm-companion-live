import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { i18n } from '@/shared/i18n';
import { blockStorage } from '@/test/block-storage';
import { CODE, playerSnapshot, SESSION_ID } from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
import { problem, recordRequests } from '@/test/handlers';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';
import { readGuest, resetGuestMemory } from '../guest-identity';

const identity = { sessionId: SESSION_ID, guestId: 'guest-1', name: 'Ana', guestToken: 'token-1' };

function openJoin(path = `/join?code=${CODE}`) {
  const hub = createFakeHub();
  hub.reply('Join', () => playerSnapshot());
  const app = renderRoute(path, { connectionFactory: hub.factory });
  return { hub, ...app };
}

describe('Join page', () => {
  it('prefills the code, joins with a plain request and keeps the identity for the play screen', async () => {
    server.use(http.post(`/api/sessions/${CODE}/join`, () => HttpResponse.json(identity)));
    const requests = recordRequests();
    const { user, router, hub } = openJoin(`/join?code=${CODE.toLowerCase()}`);
    expect(screen.getByLabelText('Join code')).toHaveValue(CODE);

    await user.type(screen.getByLabelText('Your name'), '  Ana ');
    await user.click(screen.getByRole('button', { name: 'Join' }));

    await expect.poll(() => router.state.location.pathname).toBe(`/play/${CODE}`);
    const post = requests.find((request) => request.method === 'POST')!;
    expect(await post.json()).toEqual({ name: 'Ana' });
    // A guest has no antiforgery token: the shared client (which fetches one first) is not used.
    expect(post.headers.get('X-CSRF-TOKEN')).toBeNull();
    expect(requests.some((request) => request.url.endsWith('/api/auth/antiforgery'))).toBe(false);
    expect(readGuest(CODE)).toEqual({
      sessionId: SESSION_ID,
      guestId: 'guest-1',
      name: 'Ana',
      token: 'token-1',
    });
    await waitFor(() => expect(hub.connections).toHaveLength(1));
    expect(hub.connection.options.guestToken).toBe('token-1');
  });

  it('validates the code and the name before sending anything', async () => {
    const requests = recordRequests();
    const { user } = openJoin('/join');

    await user.type(screen.getByLabelText('Join code'), 'ABC');
    await user.click(screen.getByRole('button', { name: 'Join' }));

    expect(await screen.findByText('The code has 6 letters and digits.')).toBeInTheDocument();
    expect(screen.getByText('The name must have 1 to 40 characters.')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it.each([
    ['an unknown code', () => new HttpResponse(null, { status: 404 }), 'No combat found with that code.'],
    ['an ended combat', () => problem(409, 'SessionEnded'), 'The combat has ended.'],
    [
      'an expired combat',
      () => problem(410, 'SessionExpired'),
      'The combat expired after 12 hours without activity.',
    ],
    [
      'the rate limit',
      () => new HttpResponse(null, { status: 429 }),
      'Too many attempts. Wait a minute and try again.',
    ],
  ])('explains %s', async (_label, answer, message) => {
    server.use(http.post(`/api/sessions/${CODE}/join`, answer));
    const { user } = openJoin();

    await user.type(screen.getByLabelText('Your name'), 'Ana');
    await user.click(screen.getByRole('button', { name: 'Join' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(readGuest(CODE)).toBeNull();
  });

  it('still plays in this page session when the browser blocks storage', async () => {
    server.use(http.post(`/api/sessions/${CODE}/join`, () => HttpResponse.json(identity)));
    const { user, router, hub } = openJoin();
    const unblock = blockStorage();
    try {
      await user.type(screen.getByLabelText('Your name'), 'Ana');
      await user.click(screen.getByRole('button', { name: 'Join' }));

      await expect.poll(() => router.state.location.pathname).toBe(`/play/${CODE}`);
      await waitFor(() => expect(hub.callsTo('Join')).toHaveLength(1));
    } finally {
      unblock();
      resetGuestMemory();
    }
  });

  it('is available in Spanish', async () => {
    await act(() => i18n.changeLanguage('es'));
    openJoin();

    expect(await screen.findByRole('heading', { name: 'Unirse a un combate' })).toBeInTheDocument();
    expect(screen.getByLabelText('Tu nombre')).toBeInTheDocument();
  });

  it('does not need the DM to be signed in', async () => {
    server.use(http.get('/api/auth/me', () => new HttpResponse(null, { status: 401 })));
    openJoin();

    expect(await screen.findByRole('heading', { name: 'Join a combat' })).toBeInTheDocument();
  });
});
