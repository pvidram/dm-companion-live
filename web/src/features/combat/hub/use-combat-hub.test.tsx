import { act, render, screen, waitFor } from '@testing-library/react';
import { HttpError } from '@microsoft/signalr';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';
import {
  CODE,
  commandFailure,
  commandOk,
  dmSnapshot,
  dmView,
  logEntry,
  playerSnapshot,
  snapshotFailure,
} from '@/test/combat-fixtures';
import { i18n } from '@/shared/i18n';
import { createFakeHub } from '@/test/fake-hub';
import { readGuest, saveGuest } from '../guest-identity';
import { CombatConnectionProvider } from './combat-connection-provider';
import { useCombatHub } from './use-combat-hub';

const identity = { sessionId: 's', guestId: 'g', name: 'Ana', token: 'token-1' };

function Probe({ guestToken }: { guestToken?: string }) {
  const hub = useCombatHub({ code: CODE, guestToken });
  return (
    <div>
      <p data-testid="connection">{hub.state.connection}</p>
      <p data-testid="version">{hub.state.version}</p>
      <p data-testid="role">{hub.state.view?.role ?? ''}</p>
      <p data-testid="error">{hub.state.error ?? ''}</p>
      <p data-testid="log">{hub.state.log.map((entry) => entry.type).join(',')}</p>
      <p data-testid="pending">{String(hub.pending)}</p>
      <button type="button" onClick={() => void hub.commands.nextTurn()}>
        next
      </button>
    </div>
  );
}

function setup(guestToken?: string) {
  return setupWith(createFakeHub(), guestToken);
}

function setupWith(hub: ReturnType<typeof createFakeHub>, guestToken?: string) {
  hub.reply('Join', () =>
    guestToken ? playerSnapshot() : dmSnapshot(dmView(), [logEntry(4, 'CombatStarted')]),
  );
  const router = createMemoryRouter(
    [
      { path: '/play', element: <Probe guestToken={guestToken} /> },
      { path: '/', element: <p>start page</p> },
      { path: '/join', element: <p>join page</p> },
    ],
    { initialEntries: ['/play'] },
  );
  const view = render(
    <CombatConnectionProvider factory={hub.factory}>
      <RouterProvider router={router} />
    </CombatConnectionProvider>,
  );
  const text = (id: string) => screen.getByTestId(id).textContent;
  return { hub, router, text, user: userEvent.setup(), ...view };
}

describe('useCombatHub', () => {
  it('connects, joins with the code and stores the snapshot and the log', async () => {
    const { hub, text } = setup();

    await waitFor(() => expect(text('connection')).toBe('live'));

    expect(hub.connection.started).toBe(true);
    expect(hub.callsTo('Join')).toEqual([{ method: 'Join', args: [CODE] }]);
    expect(text('version')).toBe('5');
    expect(text('role')).toBe('dm');
    expect(text('log')).toBe('CombatStarted');
  });

  it('gives the factory the guest token and the UI language', async () => {
    const { hub, text } = setup('token-1');

    await waitFor(() => expect(text('connection')).toBe('live'));

    expect(hub.connection.options).toEqual({ guestToken: 'token-1', lang: 'en' });
    expect(text('role')).toBe('player');
  });

  it('applies server messages, ignores stale snapshots and de-duplicates the log', async () => {
    const { hub, text } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));

    act(() => hub.connection.emit('DmSnapshot', dmView({ version: 6 })));
    act(() => hub.connection.emit('DmSnapshot', dmView({ version: 3 })));
    act(() =>
      hub.connection.emit('LogAppended', [logEntry(4, 'CombatStarted'), logEntry(5, 'TurnAdvanced')]),
    );

    expect(text('version')).toBe('6');
    expect(text('log')).toBe('CombatStarted,TurnAdvanced');
  });

  it('sends a command with the version of the latest view and shows it as pending meanwhile', async () => {
    const { hub, text, user } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    let finish: (value: unknown) => void = () => undefined;
    hub.reply('NextTurn', () => new Promise((resolve) => (finish = resolve)));

    await user.click(screen.getByRole('button', { name: 'next' }));

    expect(hub.callsTo('NextTurn')).toEqual([{ method: 'NextTurn', args: [5] }]);
    expect(text('pending')).toBe('true');
    await act(async () => finish(commandOk(6)));
    await waitFor(() => expect(text('pending')).toBe('false'));
  });

  it('re-fetches the snapshot and shows a toast on Conflict', async () => {
    const error = vi.spyOn(toast, 'error');
    const { hub, text, user } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    hub.reply('NextTurn', () => commandFailure('Conflict', 7));
    hub.reply('GetSnapshot', () => dmSnapshot(dmView({ version: 7 })));

    await user.click(screen.getByRole('button', { name: 'next' }));

    await waitFor(() => expect(text('version')).toBe('7'));
    expect(error.mock.calls[0]?.[0]).toBe('Someone else changed this first. Try again.');
  });

  it('re-fetches the snapshot when the hub call throws (a broadcast can fail after the commit)', async () => {
    const error = vi.spyOn(toast, 'error');
    const { hub, text, user } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    hub.reply('NextTurn', () => {
      throw new Error('An unexpected error occurred invoking NextTurn');
    });
    hub.reply('GetSnapshot', () => dmSnapshot(dmView({ version: 6 })));

    await user.click(screen.getByRole('button', { name: 'next' }));

    await waitFor(() => expect(text('version')).toBe('6'));
    expect(error.mock.calls[0]?.[0]).toBe('Something went wrong.');
  });

  it('does not re-fetch for an ordinary rejection, only toasts it', async () => {
    const error = vi.spyOn(toast, 'error');
    const { hub, text, user } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    hub.reply('NextTurn', () => commandFailure('SessionEnded', 5));

    await user.click(screen.getByRole('button', { name: 'next' }));

    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(error.mock.calls[0]?.[0]).toBe('The combat has ended.');
    expect(hub.callsTo('GetSnapshot')).toHaveLength(0);
  });

  it('joins again after a reconnect: the new connection has forgotten the session', async () => {
    const { hub, text } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));

    act(() => hub.connection.reconnecting());
    expect(text('connection')).toBe('reconnecting');
    hub.reply('Join', () => dmSnapshot(dmView({ version: 8 })));
    act(() => hub.connection.reconnected());

    await waitFor(() => expect(text('version')).toBe('8'));
    expect(text('connection')).toBe('live');
    expect(hub.callsTo('Join')).toHaveLength(2);
    expect(hub.callsTo('GetSnapshot')).toHaveLength(0);
  });

  it('does not write a late Join of a disposed connection to the store', async () => {
    const hub = createFakeHub();
    const releases: ((value: unknown) => void)[] = [];
    hub.reply('Join', () => new Promise((resolve) => releases.push(resolve)));
    const router = createMemoryRouter([{ path: '/play', element: <Probe /> }], { initialEntries: ['/play'] });
    render(
      <CombatConnectionProvider factory={hub.factory}>
        <RouterProvider router={router} />
      </CombatConnectionProvider>,
    );
    await waitFor(() => expect(hub.callsTo('Join')).toHaveLength(1));

    // The language changes: the effect re-runs with a new connection while the old Join is pending.
    await act(async () => {
      await i18n.changeLanguage('es');
    });
    await waitFor(() => expect(hub.connections).toHaveLength(2));
    expect(hub.connections[0]?.stopped).toBe(true);
    await waitFor(() => expect(hub.callsTo('Join')).toHaveLength(2));

    // The new Join is also pending: resolving the stale one must not make the screen live.
    await act(async () => releases[0]?.(dmSnapshot(dmView(), [])));
    expect(screen.getByTestId('connection').textContent).not.toBe('live');
  });

  it('sends the DM to the start page when the connection closes for good', async () => {
    const { hub, router, text } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));

    act(() => hub.connection.close());

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(screen.getByText('start page')).toBeInTheDocument();
    expect(router.state.location.state).toEqual({ notice: 'expired' });
  });

  it('sends a guest to /join with a notice when the connection closes after failed reconnects (the token expired)', async () => {
    saveGuest(CODE, identity);
    const { hub, router, text } = setup('token-1');
    await waitFor(() => expect(text('connection')).toBe('live'));

    act(() => hub.connection.reconnecting());
    act(() => hub.connection.close(new Error('Unauthorized')));

    await waitFor(() => expect(router.state.location.pathname).toBe('/join'));
    expect(router.state.location.search).toBe(`?code=${CODE}`);
    expect(router.state.location.state).toEqual({ notice: 'expired' });
    expect(readGuest(CODE)).toBeNull();
  });

  it('sends a guest to /join when the connection comes back but the session no longer accepts it', async () => {
    saveGuest(CODE, identity);
    const { hub, router, text } = setup('token-1');
    await waitFor(() => expect(text('connection')).toBe('live'));

    hub.reply('Join', () => snapshotFailure('SessionNotFound'));
    act(() => hub.connection.reconnected());

    await waitFor(() => expect(router.state.location.pathname).toBe('/join'));
    expect(router.state.location.state).toEqual({ notice: 'expired' });
    expect(readGuest(CODE)).toBeNull();
  });

  it('sends a guest to /join when the connection is refused at negotiation (bad or expired token)', async () => {
    saveGuest(CODE, identity);
    const hub = createFakeHub();
    hub.failStart(new HttpError('Unauthorized', 401));
    const { router } = setupWith(hub, 'token-1');

    await waitFor(() => expect(router.state.location.pathname).toBe('/join'));

    expect(router.state.location.search).toBe(`?code=${CODE}`);
    expect(router.state.location.state).toEqual({ notice: 'expired' });
    expect(readGuest(CODE)).toBeNull();
    expect(hub.callsTo('Join')).toHaveLength(0);
  });

  it('sends the DM to the start page when the connection is refused at negotiation (expired cookie)', async () => {
    const hub = createFakeHub();
    hub.failStart(new HttpError('Unauthorized', 401));
    const { router } = setupWith(hub);

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));

    expect(router.state.location.state).toEqual({ notice: 'expired' });
    expect(hub.callsTo('Join')).toHaveLength(0);
  });

  it('shows a HubError when the connection fails to start for another reason', async () => {
    const hub = createFakeHub();
    hub.failStart(new Error('Failed to fetch'));
    const { router, text } = setupWith(hub);

    await waitFor(() => expect(text('error')).toBe('HubError'));

    expect(text('connection')).toBe('closed');
    expect(router.state.location.pathname).toBe('/play');
  });

  it('keeps the connection live and the view when the Join after a reconnect fails, retrying it once', async () => {
    const { hub, text } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    hub.reply('Join', () => {
      throw new Error('boom');
    });

    act(() => hub.connection.reconnected());

    await waitFor(() => expect(hub.callsTo('Join')).toHaveLength(3));
    await waitFor(() => expect(text('error')).toBe('HubError'));
    expect(text('connection')).toBe('live');
    expect(text('version')).toBe('5');
  });

  it('recovers when the retried Join after a reconnect succeeds', async () => {
    const { hub, text } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    let calls = 0;
    hub.reply('Join', () => {
      calls += 1;
      if (calls === 1) {
        throw new Error('boom');
      }

      return dmSnapshot(dmView({ version: 9 }));
    });

    act(() => hub.connection.reconnected());

    await waitFor(() => expect(text('version')).toBe('9'));
    expect(text('error')).toBe('');
    expect(text('connection')).toBe('live');
  });

  it('keeps the DM on the screen with the error when the first Join fails', async () => {
    const hub = createFakeHub();
    hub.reply('Join', () => snapshotFailure('SessionNotFound'));
    const router = createMemoryRouter([{ path: '/play', element: <Probe /> }], { initialEntries: ['/play'] });
    render(
      <CombatConnectionProvider factory={hub.factory}>
        <RouterProvider router={router} />
      </CombatConnectionProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('error').textContent).toBe('SessionNotFound'));

    expect(screen.getByTestId('connection').textContent).toBe('closed');
    expect(router.state.location.pathname).toBe('/play');
  });

  it('stops the connection on unmount and ignores what it says afterwards', async () => {
    const { hub, router, text, unmount } = setup();
    await waitFor(() => expect(text('connection')).toBe('live'));
    const connection = hub.connection;

    unmount();
    connection.close();

    expect(connection.stopped).toBe(true);
    expect(router.state.location.pathname).toBe('/play');
  });
});
