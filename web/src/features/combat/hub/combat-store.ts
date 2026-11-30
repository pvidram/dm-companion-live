import { useSyncExternalStore } from 'react';
import type { CombatErrorCode, DmView, LogEntry, PlayerView, SnapshotResult } from '@/shared/api/types';

/** The log keeps this many entries (the latest). */
export const LOG_LIMIT = 200;

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'closed';

/** A hub error code, or `HubError` when the call itself failed (the server threw, or the link dropped). */
export type HubErrorCode = CombatErrorCode | 'HubError';

export type CombatView = { role: 'dm'; dm: DmView } | { role: 'player'; player: PlayerView };

export interface CombatState {
  view: CombatView | null;
  /** The version of `view`: the `expectedVersion` of the next command. */
  version: number;
  log: LogEntry[];
  connection: ConnectionState;
  error: HubErrorCode | null;
}

export const initialCombatState: CombatState = {
  view: null,
  version: 0,
  log: [],
  connection: 'connecting',
  error: null,
};

export function viewVersion(view: CombatView): number {
  return view.role === 'dm' ? view.dm.version : view.player.version;
}

/** The half of a snapshot answer the caller got (`dm` or `player`; the other is `null` on the wire). */
export function viewOf(result: SnapshotResult): CombatView | null {
  if (result.dm != null) {
    return { role: 'dm', dm: result.dm };
  }

  if (result.player != null) {
    return { role: 'player', player: result.player };
  }

  return null;
}

/** Broadcasts after a commit are not ordered: a snapshot older than the one held is dropped. */
export function applySnapshot(state: CombatState, view: CombatView): CombatState {
  const version = viewVersion(view);
  if (state.view !== null && version < state.version) {
    return state;
  }

  return { ...state, view, version };
}

/** A snapshot answer (`Join`, `GetSnapshot`): the view, the log tail it carries, and no error. */
export function applySnapshotResult(
  state: CombatState,
  view: CombatView,
  log: readonly LogEntry[],
): CombatState {
  const next = applySnapshot(state, view);
  return { ...next, log: appendLog(next.log, log), error: null };
}

export function withConnection(state: CombatState, connection: ConnectionState): CombatState {
  return state.connection === connection ? state : { ...state, connection };
}

/** Merges entries by `version` (the snapshot and the broadcasts overlap), ordered, the latest `LOG_LIMIT`. */
export function appendLog(log: readonly LogEntry[], entries: readonly LogEntry[]): LogEntry[] {
  const byVersion = new Map<number, LogEntry>();
  for (const entry of [...log, ...entries]) {
    byVersion.set(entry.version, entry);
  }

  return [...byVersion.values()].sort((a, b) => a.version - b.version).slice(-LOG_LIMIT);
}

export interface CombatStore {
  getState: () => CombatState;
  subscribe: (listener: () => void) => () => void;
  /** Replaces the state with the result of `change`; subscribers hear about it only when it is a new object. */
  update: (change: (state: CombatState) => CombatState) => void;
}

/** A minimal store: no library, just what `useSyncExternalStore` needs. */
export function createCombatStore(initial: CombatState = initialCombatState): CombatStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update: (change) => {
      const next = change(state);
      if (next === state) {
        return;
      }

      state = next;
      listeners.forEach((listener) => listener());
    },
  };
}

export function useCombatState(store: CombatStore): CombatState {
  return useSyncExternalStore(store.subscribe, store.getState);
}
