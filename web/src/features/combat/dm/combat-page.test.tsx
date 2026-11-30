import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { DmView } from '@/shared/api/types';
import { i18n } from '@/shared/i18n';
import {
  CODE,
  commandOk,
  dmSnapshot,
  dmView,
  logEntry,
  lyra,
  orc,
  snapshotFailure,
} from '@/test/combat-fixtures';
import { createFakeHub } from '@/test/fake-hub';
import { owlbear } from '@/test/fixtures';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

function openCombat(view: DmView = dmView()) {
  // Selecting the orc loads its stat block over REST.
  server.use(
    http.get('/api/srd/monsters/orc', () => HttpResponse.json({ ...owlbear, slug: 'orc', name: 'Orc' })),
  );
  const hub = createFakeHub();
  hub.reply('Join', () => dmSnapshot(view));
  const app = renderRoute(`/combat/${CODE}`, { connectionFactory: hub.factory });
  return { hub, ...app };
}

const initiativeList = () => screen.findByRole('list', { name: 'Initiative order' });

/** Commands disable the top-bar buttons while they are in flight: wait for that to end before the next click. */
const idle = () =>
  waitFor(() => expect(screen.getByRole('button', { name: 'Roll monster initiative' })).toBeEnabled());

describe('DM combat screen', () => {
  it('shows the status, the code, the initiative order and who has the turn', async () => {
    openCombat(
      dmView({
        combatants: [
          { ...lyra, claimedBy: 'guest-1', claimedByName: 'Ana' },
          { ...orc, isHidden: true },
        ],
      }),
    );

    const rows = within(await initiativeList()).getAllByRole('listitem');

    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute('aria-current', 'true');
    expect(rows[1]).not.toHaveAttribute('aria-current');
    expect(within(rows[0]!).getByText('Claimed by Ana')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('HP 20/20')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Hidden')).toBeInTheDocument();
    expect(screen.getByText(CODE)).toBeInTheDocument();
    expect(screen.getByText('In combat')).toBeInTheDocument();
    expect(screen.getByText("Round 1: it is Lyra's turn")).toBeInTheDocument();
  });

  it('shows "claimed" without a name for a character claimed before names were stored', async () => {
    openCombat(dmView({ combatants: [{ ...lyra, claimedBy: 'guest-1', claimedByName: null }, orc] }));

    expect(within(await initiativeList()).getByText('Claimed')).toBeInTheDocument();
  });

  it('follows the server: a broadcast moves the turn and changes the hit points', async () => {
    const { hub } = openCombat();
    await initiativeList();

    act(() =>
      hub.connection.emit(
        'DmSnapshot',
        dmView({ version: 6, currentTurnId: orc.id, combatants: [{ ...lyra, currentHp: 14 }, orc] }),
      ),
    );

    expect(screen.getByText('HP 14/20')).toBeInTheDocument();
    expect(screen.getByText('Orc').closest('li')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText("Round 1: it is Orc's turn")).toBeInTheDocument();
  });

  it('focuses the damage field with D and applies damage', async () => {
    const { hub, user } = openCombat();
    hub.reply('ApplyDamage', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    await user.keyboard('d');
    const amount = screen.getByLabelText('Amount');
    expect(amount).toHaveFocus();
    await user.keyboard('5');
    await user.click(screen.getByRole('button', { name: 'Damage' }));

    expect(hub.callsTo('ApplyDamage')).toEqual([{ method: 'ApplyDamage', args: [lyra.id, 5, 5] }]);
    await waitFor(() => expect(screen.getByLabelText('Amount')).toHaveValue(null));
  });

  it('heals and sets temporary hit points', async () => {
    const { hub, user } = openCombat();
    hub.reply('Heal', () => commandOk(6));
    hub.reply('SetTempHp', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    await user.type(screen.getByLabelText('Amount'), '4');
    await user.click(screen.getByRole('button', { name: 'Heal' }));
    await waitFor(() => expect(screen.getByLabelText('Amount')).toHaveValue(null));
    await idle();
    await user.type(screen.getByLabelText('Amount'), '3');
    await user.click(screen.getByRole('button', { name: 'Temp HP' }));

    expect(hub.callsTo('Heal')[0]?.args).toEqual([lyra.id, 4, 5]);
    expect(hub.callsTo('SetTempHp')[0]?.args).toEqual([lyra.id, 3, 5]);
  });

  it('does not turn a typed N into "next turn", but the shortcut works anywhere else', async () => {
    const { hub, user } = openCombat();
    hub.reply('NextTurn', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    await user.click(screen.getByLabelText('Amount'));
    await user.keyboard('n');
    expect(hub.callsTo('NextTurn')).toHaveLength(0);

    await user.click(document.body);
    await user.keyboard('n');
    await waitFor(() => expect(hub.callsTo('NextTurn')).toEqual([{ method: 'NextTurn', args: [5] }]));
  });

  it('ignores the auto-repeat of a held N: one key press is one turn', async () => {
    const { hub, user } = openCombat();
    hub.reply('NextTurn', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));
    await user.click(document.body);

    fireEvent.keyDown(document.body, { key: 'n', repeat: true });
    fireEvent.keyDown(document.body, { key: 'n', repeat: true });
    expect(hub.callsTo('NextTurn')).toHaveLength(0);

    fireEvent.keyDown(document.body, { key: 'n' });
    await waitFor(() => expect(hub.callsTo('NextTurn')).toHaveLength(1));
  });

  it('starts the combat from the lobby and rolls monster initiative', async () => {
    const { hub, user } = openCombat(dmView({ status: 'Lobby', currentTurnId: null }));
    hub.reply('Start', () => commandOk(6));
    hub.reply('RollMonsterInitiative', () => commandOk(6));
    await initiativeList();
    expect(screen.queryByRole('button', { name: 'Next turn (N)' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Roll monster initiative' }));
    await idle();
    await user.click(screen.getByRole('button', { name: 'Start' }));

    expect(hub.callsTo('RollMonsterInitiative')).toEqual([{ method: 'RollMonsterInitiative', args: [5] }]);
    expect(hub.callsTo('Start')).toEqual([{ method: 'Start', args: [5] }]);
  });

  it('asks before ending the combat', async () => {
    const { hub, user } = openCombat();
    hub.reply('End', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: 'End combat' }));
    expect(hub.callsTo('End')).toHaveLength(0);

    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'End combat' }));

    expect(hub.callsTo('End')).toEqual([{ method: 'End', args: [5] }]);
  });

  it('offers no actions once the combat has ended', async () => {
    openCombat(dmView({ status: 'Ended' }));
    await initiativeList();

    expect(screen.getByText('The combat has ended.')).toBeInTheDocument();
    for (const name of ['Start', 'Next turn (N)', 'End combat', 'Roll monster initiative']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('sets the initiative and the conditions of the selected combatant', async () => {
    const { hub, user } = openCombat(dmView({ combatants: [{ ...lyra, conditions: ['Prone'] }, orc] }));
    hub.reply('SetInitiative', () => commandOk(6));
    hub.reply('SetConditions', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    await user.clear(screen.getByLabelText('Initiative'));
    await user.type(screen.getByLabelText('Initiative'), '21');
    await user.click(screen.getByRole('button', { name: 'Set' }));
    await idle();
    expect(screen.getByRole('checkbox', { name: 'Prone' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Poisoned' }));

    expect(hub.callsTo('SetInitiative')[0]?.args).toEqual([lyra.id, 21, 5]);
    expect(hub.callsTo('SetConditions')[0]?.args).toEqual([lyra.id, ['Prone', 'Poisoned'], 5]);
  });

  it('reveals, renames and removes a monster, with a confirmation for removing', async () => {
    const { hub, user } = openCombat(dmView({ combatants: [lyra, { ...orc, isHidden: true }] }));
    for (const method of ['Reveal', 'RenameCombatant', 'Remove']) {
      hub.reply(method, () => commandOk(6));
    }
    await user.click(await screen.findByRole('button', { name: /Orc/ }));

    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    await idle();
    await user.type(screen.getByLabelText('New name'), 'Orc chief');
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await idle();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(hub.callsTo('Remove')).toHaveLength(0);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));

    expect(hub.callsTo('Reveal')[0]?.args).toEqual([orc.id, 5]);
    expect(hub.callsTo('RenameCombatant')[0]?.args).toEqual([orc.id, 'Orc chief', 5]);
    expect(hub.callsTo('Remove')[0]?.args).toEqual([orc.id, 5]);
  });

  it('can rename monsters only, and release the claim of claimed characters only', async () => {
    const { hub, user } = openCombat(
      dmView({ combatants: [{ ...lyra, claimedBy: 'guest-1', claimedByName: 'Ana' }, orc] }),
    );
    hub.reply('ReleaseClaim', () => commandOk(6));
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    expect(screen.queryByLabelText('New name')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Release claim' }));
    await user.click(screen.getByRole('button', { name: /Orc/ }));

    expect(hub.callsTo('ReleaseClaim')[0]?.args).toEqual([lyra.id, 5]);
    expect(screen.queryByRole('button', { name: 'Release claim' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('New name')).toBeInTheDocument();
  });

  it('shows the stat block of an SRD monster, loaded over REST', async () => {
    const { user } = openCombat();

    await user.click(await screen.findByRole('button', { name: /Orc/ }));

    const block = await screen.findByRole('article');
    expect(within(block).getByText('59 (7d10+21)')).toBeInTheDocument();
  });

  it('writes the log as sentences, in a polite live region', async () => {
    const { hub } = openCombat();
    await initiativeList();

    act(() =>
      hub.connection.emit('LogAppended', [
        logEntry(6, 'DamageApplied', { name: 'Lyra', amount: '5', kind: 'Pc' }),
        logEntry(7, 'CharacterClaimed', { name: 'Lyra', kind: 'Pc' }, 'Ana'),
      ]),
    );

    const log = screen.getByRole('list', { name: 'Combat log' });
    expect(log).toHaveAttribute('aria-live', 'polite');
    expect(
      within(log)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Ana is now playing Lyra', 'DM dealt 5 damage to Lyra']);
  });

  it('shows the connection state', async () => {
    const { hub } = openCombat();
    await initiativeList();
    expect(screen.getByText('Live')).toBeInTheDocument();

    act(() => hub.connection.reconnecting());

    expect(screen.getByText('Reconnecting…')).toBeInTheDocument();
  });

  it('copies the join code and shows a QR code for the join address', async () => {
    const { user } = openCombat();
    await initiativeList();

    await user.click(screen.getByRole('button', { name: 'Copy code' }));
    await expect(navigator.clipboard.readText()).resolves.toBe(CODE);

    await user.click(screen.getByRole('button', { name: 'Show QR code' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(`${window.location.origin}/join?code=${CODE}`)).toBeInTheDocument();
    expect(dialog.querySelector('svg')).not.toBeNull();
  });

  it('shows the error and a way back when the code is not a combat of this DM', async () => {
    const hub = createFakeHub();
    hub.reply('Join', () => snapshotFailure('SessionNotFound'));
    renderRoute(`/combat/${CODE}`, { connectionFactory: hub.factory });

    expect(await screen.findByText('No combat found with that code.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to tables' })).toHaveAttribute('href', '/tables');
  });

  it('puts the combatant panel in a bottom sheet on narrow screens', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const { user } = openCombat();
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByLabelText('Amount')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('is available in Spanish', async () => {
    await act(() => i18n.changeLanguage('es'));
    openCombat();

    expect(await screen.findByRole('list', { name: 'Orden de iniciativa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Siguiente turno (N)' })).toBeInTheDocument();
  });

  it('shows an error banner with a retry when a rejoin fails but the screen still has a view', async () => {
    const { hub, user } = openCombat();
    await initiativeList();
    let joins = 0;
    hub.reply('Join', () => (++joins === 1 ? snapshotFailure('SessionNotFound') : dmSnapshot()));

    act(() => hub.connection.reconnected());

    const banner = await screen.findByRole('alert');
    expect(within(banner).getByText('No combat found with that code.')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Initiative order' })).toBeInTheDocument();

    await user.click(within(banner).getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(hub.connections).toHaveLength(2);
  });

  it('keeps every control disabled until the connection is live', async () => {
    const { hub, user } = openCombat();
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));

    act(() => hub.connection.reconnecting());

    for (const name of ['Roll monster initiative', 'Next turn (N)', 'End combat', 'Damage', 'Set']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }

    expect(screen.getByLabelText('Amount')).toBeDisabled();
    expect(screen.getByLabelText('Initiative')).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Prone' })).toBeDisabled();
    await user.keyboard('n');
    expect(hub.callsTo('NextTurn')).toHaveLength(0);
  });

  it('shows the initiative the server sends until the DM types a different one', async () => {
    const { hub, user } = openCombat();
    await user.click(await screen.findByRole('button', { name: /Lyra/ }));
    expect(screen.getByLabelText('Initiative')).toHaveValue(18);

    act(() =>
      hub.connection.emit(
        'DmSnapshot',
        dmView({ version: 6, combatants: [{ ...lyra, initiative: 22 }, orc] }),
      ),
    );

    expect(screen.getByLabelText('Initiative')).toHaveValue(22);

    await user.clear(screen.getByLabelText('Initiative'));
    await user.type(screen.getByLabelText('Initiative'), '9');
    act(() =>
      hub.connection.emit(
        'DmSnapshot',
        dmView({ version: 7, combatants: [{ ...lyra, initiative: 25 }, orc] }),
      ),
    );

    expect(screen.getByLabelText('Initiative')).toHaveValue(9);
  });

  it('wraps the screen in a main landmark', async () => {
    openCombat();
    await initiativeList();

    expect(screen.getByRole('main')).toBeInTheDocument();
  });
});
