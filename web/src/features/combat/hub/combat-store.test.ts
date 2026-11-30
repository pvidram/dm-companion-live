import { describe, expect, it, vi } from 'vitest';
import {
  dmSnapshot,
  dmView,
  logEntry,
  playerSnapshot,
  playerView,
  snapshotFailure,
} from '@/test/combat-fixtures';
import {
  appendLog,
  applySnapshot,
  applySnapshotResult,
  type CombatView,
  createCombatStore,
  initialCombatState,
  LOG_LIMIT,
  viewOf,
  withConnection,
} from './combat-store';

const dm = (version: number): CombatView => ({ role: 'dm', dm: dmView({ version }) });

describe('applySnapshot', () => {
  it('keeps the first view and its version', () => {
    const state = applySnapshot(initialCombatState, dm(5));

    expect(state.view).toEqual(dm(5));
    expect(state.version).toBe(5);
  });

  it('accepts a newer snapshot and a re-sent one with the same version', () => {
    const held = applySnapshot(initialCombatState, dm(5));

    expect(applySnapshot(held, dm(6)).version).toBe(6);
    expect(applySnapshot(held, dm(5)).version).toBe(5);
  });

  it('ignores a snapshot older than the one held: broadcasts after a commit are not ordered', () => {
    const held = applySnapshot(initialCombatState, dm(5));

    expect(applySnapshot(held, dm(4))).toBe(held);
  });

  it('reads the version of a player view too', () => {
    const state = applySnapshot(initialCombatState, { role: 'player', player: playerView({ version: 9 }) });

    expect(state.version).toBe(9);
  });
});

describe('applySnapshotResult', () => {
  it('stores the view, merges the log and clears the error', () => {
    const failed = { ...initialCombatState, error: 'HubError' as const };

    const state = applySnapshotResult(failed, dm(5), [logEntry(4, 'CombatStarted')]);

    expect(state.error).toBeNull();
    expect(state.log.map((entry) => entry.version)).toEqual([4]);
  });
});

describe('viewOf', () => {
  it('picks the DM or the player half and tolerates a failure', () => {
    expect(viewOf(dmSnapshot())?.role).toBe('dm');
    expect(viewOf(playerSnapshot())?.role).toBe('player');
    expect(viewOf(snapshotFailure('SessionNotFound'))).toBeNull();
  });
});

describe('withConnection', () => {
  it('changes the connection state and keeps the same state object when nothing changes', () => {
    const live = withConnection(initialCombatState, 'live');

    expect(live.connection).toBe('live');
    expect(withConnection(live, 'live')).toBe(live);
  });
});

describe('appendLog', () => {
  it('de-duplicates by version and keeps the entries ordered', () => {
    const log = appendLog(
      [logEntry(1, 'A'), logEntry(3, 'C')],
      [logEntry(3, 'C'), logEntry(2, 'B'), logEntry(4, 'D')],
    );

    expect(log.map((entry) => entry.type)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('keeps the latest 200 entries', () => {
    const many = Array.from({ length: 250 }, (_, index) => logEntry(index + 1, 'DamageApplied'));

    const log = appendLog([], many);

    expect(log).toHaveLength(LOG_LIMIT);
    expect(log[0]?.version).toBe(51);
    expect(log.at(-1)?.version).toBe(250);
  });

  it('does not change the log it was given', () => {
    const held = [logEntry(1, 'A')];

    appendLog(held, [logEntry(2, 'B')]);

    expect(held).toHaveLength(1);
  });
});

describe('createCombatStore', () => {
  it('tells subscribers about a change, not about a no-op, and stops after unsubscribe', () => {
    const store = createCombatStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.update((state) => withConnection(state, 'live'));
    store.update((state) => state);
    unsubscribe();
    store.update((state) => withConnection(state, 'closed'));

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getState().connection).toBe('closed');
  });
});
