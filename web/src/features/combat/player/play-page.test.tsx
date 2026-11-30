import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PlayerView } from '@/shared/api/types';
import { i18n } from '@/shared/i18n';
import {
  CODE,
  commandOk,
  logEntry,
  lyra,
  orc,
  playerLyra,
  playerOrc,
  playerSnapshot,
  playerView,
  SESSION_ID,
  snapshotFailure,
} from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
import { renderRoute } from '@/test/render';
import { readGuest, saveGuest } from '../guest-identity';

const identity = { sessionId: SESSION_ID, guestId: 'guest-1', name: 'Ana', token: 'token-1' };
const mine = { ...playerLyra, isClaimed: true, isMine: true };
const withMine = (overrides: Partial<PlayerView> = {}) =>
  playerView({ combatants: [mine, playerOrc], ...overrides });

function openPlay(view: PlayerView = playerView(), { stored = true } = {}) {
  if (stored) {
    saveGuest(CODE, identity);
  }

  const hub = createFakeHub();
  hub.reply('Join', () => playerSnapshot(view));
  for (const method of ['Claim', 'ApplyDamage', 'Heal', 'SetTempHp', 'SetInitiative', 'SetConditions']) {
    hub.reply(method, () => commandOk(6));
  }

  const app = renderRoute(`/play/${CODE}`, { connectionFactory: hub.factory });
  return { hub, ...app };
}

/** Commands disable the buttons while they are in flight: wait for that to end before the next click. */
const idle = () => waitFor(() => expect(screen.getByRole('button', { name: 'Take 1 damage' })).toBeEnabled());

describe('Player screen', () => {
  it('sends a player without an identity to the join form', async () => {
    const { router, hub } = openPlay(playerView(), { stored: false });

    await expect.poll(() => router.state.location.pathname).toBe('/join');
    expect(router.state.location.search).toBe(`?code=${CODE}`);
    expect(hub.connections).toHaveLength(0);
  });

  it('reuses the stored identity on reload and lists the free characters', async () => {
    const claimed = {
      ...playerLyra,
      id: 'cccccccc-0000-0000-0000-000000000003',
      name: 'Nim',
      isClaimed: true,
    };
    const { hub } = openPlay(playerView({ combatants: [playerLyra, claimed, playerOrc] }));

    expect(await screen.findByRole('heading', { name: 'Choose your character' })).toBeInTheDocument();

    expect(hub.connection.options).toEqual({ guestToken: 'token-1', lang: 'en' });
    expect(screen.getByRole('button', { name: /I'm Lyra/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /I'm Nim/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /I'm Orc/ })).not.toBeInTheDocument();
  });

  it('claims a character and then shows its card when the server says it is theirs', async () => {
    const { hub, user } = openPlay();

    await user.click(await screen.findByRole('button', { name: /I'm Lyra/ }));
    expect(hub.callsTo('Claim')).toEqual([{ method: 'Claim', args: [lyra.id, 5] }]);
    // No optimistic change: the card appears only when the broadcast arrives.
    expect(screen.queryByText('20 / 20')).not.toBeInTheDocument();
    act(() => hub.connection.emit('PlayerSnapshot', withMine({ version: 6 })));

    expect(await screen.findByText('20 / 20')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Choose your character' })).not.toBeInTheDocument();
  });

  it('says "Your turn!" only when the turn is theirs', async () => {
    const { hub } = openPlay(withMine());
    expect(await screen.findByText('Your turn!')).toBeInTheDocument();

    act(() => hub.connection.emit('PlayerSnapshot', withMine({ version: 6, currentTurnId: orc.id })));

    expect(screen.queryByText('Your turn!')).not.toBeInTheDocument();
    expect(screen.getByText("Round 1: it is Orc's turn")).toBeInTheDocument();
    const strip = within(screen.getByRole('list', { name: 'Turn order' }));
    expect(strip.getByText('Orc').closest('li')).toHaveAttribute('aria-current', 'true');
  });

  it('shows monsters by their HP band and never by numbers', async () => {
    openPlay(withMine({ combatants: [mine, { ...playerOrc, band: 'Bloodied' }] }));

    const strip = within(await screen.findByRole('list', { name: 'Turn order' }));

    expect(strip.getByText('Bloodied')).toBeInTheDocument();
    // The character's own hit points are public; a monster's row has no digits besides its initiative.
    expect(strip.getByText('Orc').closest('li')).toHaveTextContent(/^Orc12Bloodied$/);
  });

  it('changes hit points with the big buttons, an amount, and temporary hit points', async () => {
    const { hub, user } = openPlay(withMine());
    await screen.findByText('20 / 20');

    for (const name of ['Take 1 damage', 'Take 5 damage', 'Heal 1', 'Heal 5']) {
      await user.click(screen.getByRole('button', { name }));
      await idle();
    }

    expect(hub.callsTo('ApplyDamage').map((call) => call.args)).toEqual([
      [lyra.id, 1, 5],
      [lyra.id, 5, 5],
    ]);
    expect(hub.callsTo('Heal').map((call) => call.args)).toEqual([
      [lyra.id, 1, 5],
      [lyra.id, 5, 5],
    ]);

    await user.type(screen.getByLabelText('Amount'), '7');
    await user.click(screen.getByRole('button', { name: 'Damage' }));
    await idle();
    await user.type(screen.getByLabelText('Temporary HP'), '4');
    await user.click(screen.getByRole('button', { name: 'Set temp HP' }));

    expect(hub.callsTo('ApplyDamage')[2]?.args).toEqual([lyra.id, 7, 5]);
    expect(hub.callsTo('SetTempHp')[0]?.args).toEqual([lyra.id, 4, 5]);
  });

  it('edits the conditions of the character', async () => {
    const { hub, user } = openPlay(withMine());

    await user.click(await screen.findByRole('checkbox', { name: 'Poisoned' }));

    expect(hub.callsTo('SetConditions')[0]?.args).toEqual([lyra.id, ['Poisoned'], 5]);
  });

  it('lets the player set the initiative in the lobby', async () => {
    const { hub, user } = openPlay(withMine({ status: 'Lobby', currentTurnId: null }));

    const field = await screen.findByLabelText('Initiative');
    expect(field).toBeEnabled();
    await user.clear(field);
    await user.type(field, '21');
    await user.click(screen.getByRole('button', { name: 'Set' }));

    expect(hub.callsTo('SetInitiative')[0]?.args).toEqual([lyra.id, 21, 5]);
  });

  it('shows a new initiative from the server while the player has not typed one', async () => {
    openPlay(withMine({ status: 'Lobby', currentTurnId: null }));
    const field = await screen.findByLabelText('Initiative');
    expect(field).toHaveValue(mine.initiative);
  });

  it('follows the server for the initiative until the player types', async () => {
    const { hub, user } = openPlay(withMine({ status: 'Lobby', currentTurnId: null }));
    const field = await screen.findByLabelText('Initiative');

    act(() =>
      hub.connection.emit(
        'PlayerSnapshot',
        withMine({
          status: 'Lobby',
          currentTurnId: null,
          version: 6,
          combatants: [{ ...mine, initiative: 3 }, playerOrc],
        }),
      ),
    );
    expect(field).toHaveValue(3);

    await user.clear(field);
    await user.type(field, '9');
    act(() =>
      hub.connection.emit(
        'PlayerSnapshot',
        withMine({
          status: 'Lobby',
          currentTurnId: null,
          version: 7,
          combatants: [{ ...mine, initiative: 4 }, playerOrc],
        }),
      ),
    );
    expect(field).toHaveValue(9);

    await user.click(screen.getByRole('button', { name: 'Set' }));
    await waitFor(() => expect(field).toHaveValue(4));
  });

  it('shows the server initiative again once the combat starts, dropping an unsent draft', async () => {
    const { hub, user } = openPlay(withMine({ status: 'Lobby', currentTurnId: null }));
    const field = await screen.findByLabelText('Initiative');
    await user.clear(field);
    await user.type(field, '9');

    act(() => hub.connection.emit('PlayerSnapshot', withMine({ version: 6 })));

    await waitFor(() => expect(field).toBeDisabled());
    expect(field).toHaveValue(mine.initiative);
  });

  it('disables the commands while one is in flight or the connection is not live', async () => {
    const { hub, user } = openPlay(withMine());
    await screen.findByText('20 / 20');
    let release: () => void = () => undefined;
    hub.reply(
      'ApplyDamage',
      () =>
        new Promise((resolve) => {
          release = () => resolve(commandOk(6));
        }),
    );

    await user.click(screen.getByRole('button', { name: 'Take 1 damage' }));
    expect(screen.getByRole('button', { name: 'Take 5 damage' })).toBeDisabled();
    expect(screen.getByLabelText('Amount')).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Poisoned' })).toBeDisabled();
    release();
    await idle();

    act(() => hub.connection.reconnecting());
    expect(screen.getByRole('button', { name: 'Take 1 damage' })).toBeDisabled();
    expect(screen.getByLabelText('Amount')).toBeDisabled();
  });

  it('locks the initiative once the combat has started', async () => {
    openPlay(withMine());

    expect(await screen.findByLabelText('Initiative')).toBeDisabled();
    expect(screen.getByText('Initiative can be changed only before the combat starts.')).toBeInTheDocument();
  });

  it('shows the end screen when the combat has ended, and leaving forgets the identity', async () => {
    const { user, router } = openPlay(withMine({ status: 'Ended' }));

    expect(await screen.findByRole('heading', { name: 'The combat has ended' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Leave' }));

    await expect.poll(() => router.state.location.pathname).toBe('/join');
    expect(readGuest(CODE)).toBeNull();
  });

  it('goes back to the join form with a notice when the server no longer accepts the token', async () => {
    const hub = createFakeHub();
    hub.reply('Join', () => snapshotFailure('SessionNotFound'));
    saveGuest(CODE, identity);
    const { router } = renderRoute(`/play/${CODE}`, { connectionFactory: hub.factory });

    await expect.poll(() => router.state.location.pathname).toBe('/join');
    expect(router.state.location.search).toBe(`?code=${CODE}`);
    expect(
      await screen.findByText('Your session expired or the combat is gone. Join again to keep playing.'),
    ).toBeInTheDocument();
    expect(readGuest(CODE)).toBeNull();
  });

  it('keeps the log collapsed by default and shows names as plain text', async () => {
    const { hub, user, container } = openPlay(withMine());
    await screen.findByText('20 / 20');

    act(() =>
      hub.connection.emit('LogAppended', [
        logEntry(6, 'CharacterClaimed', { name: 'Lyra', kind: 'Pc' }, '<img src=x onerror=alert(1)>'),
      ]),
    );

    const details = screen.getByText('Log').closest('details')!;
    expect(details).not.toHaveAttribute('open');
    await user.click(screen.getByText('Log'));
    expect(details).toHaveAttribute('open');
    expect(within(details).getByText('<img src=x onerror=alert(1)> is now playing Lyra')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows when the connection is lost', async () => {
    const { hub } = openPlay(withMine());
    await screen.findByText('20 / 20');

    act(() => hub.connection.reconnecting());

    expect(screen.getByText('Reconnecting…')).toBeInTheDocument();
  });

  it('is available in Spanish', async () => {
    await act(() => i18n.changeLanguage('es'));
    openPlay(withMine());

    expect(await screen.findByText('¡Tu turno!')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Orden de turnos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recibir 5 de daño' })).toBeInTheDocument();
  });
});
