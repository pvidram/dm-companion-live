import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { clearGuest } from '@/features/combat/guest-identity';
import type { AddMonsterInput, CombatErrorCode, CommandResult, SnapshotResult } from '@/shared/api/types';
import { useLanguage } from '@/shared/i18n/use-language';
import { notifyError } from '@/shared/ui/toast';
import {
  type CombatApi,
  type CombatConnection,
  createCombatApi,
  isRejectedCredentials,
} from './combat-connection';
import { useCombatConnectionFactory } from './combat-connection-context';
import {
  appendLog,
  applySnapshot,
  applySnapshotResult,
  type CombatState,
  type CombatStore,
  createCombatStore,
  type HubErrorCode,
  useCombatState,
  viewOf,
  withConnection,
} from './combat-store';

export type CommandOutcome = { ok: true } | { ok: false; errorCode: HubErrorCode };

/** The commands a screen can send; the hook adds `expectedVersion` and handles every failure. */
export interface CombatCommands {
  addMonster(input: AddMonsterInput): Promise<CommandOutcome>;
  rollMonsterInitiative(): Promise<CommandOutcome>;
  start(): Promise<CommandOutcome>;
  nextTurn(): Promise<CommandOutcome>;
  end(): Promise<CommandOutcome>;
  applyDamage(combatantId: string, amount: number): Promise<CommandOutcome>;
  heal(combatantId: string, amount: number): Promise<CommandOutcome>;
  setTempHp(combatantId: string, amount: number): Promise<CommandOutcome>;
  setInitiative(combatantId: string, value: number): Promise<CommandOutcome>;
  setConditions(combatantId: string, conditions: readonly string[]): Promise<CommandOutcome>;
  reveal(combatantId: string): Promise<CommandOutcome>;
  remove(combatantId: string): Promise<CommandOutcome>;
  claim(combatantId: string): Promise<CommandOutcome>;
  renameCombatant(combatantId: string, name: string): Promise<CommandOutcome>;
  releaseClaim(combatantId: string): Promise<CommandOutcome>;
}

export interface CombatHub {
  state: CombatState;
  /** True while a command is in flight: screens disable their buttons. */
  pending: boolean;
  commands: CombatCommands;
  /** Opens the connection again after it failed to start. */
  retry: () => void;
}

/** Puts a snapshot answer into the store. Returns the error code when the answer is a failure. */
function adopt(store: CombatStore, result: SnapshotResult, isStale = () => false): HubErrorCode | null {
  if (isStale()) {
    return null;
  }

  if (result.error) {
    return result.error as CombatErrorCode;
  }

  const view = viewOf(result);
  if (!view) {
    return 'HubError';
  }

  store.update((state) => withConnection(applySnapshotResult(state, view, result.log), 'live'));
  return null;
}

/**
 * The one owner of the hub connection of a screen. It connects, joins the session and keeps the store in step
 * with the server: views and log entries are applied as they are broadcast, and nothing is changed
 * optimistically. A guest passes its `guestToken`; the DM leaves it out.
 */
export function useCombatHub({ code, guestToken }: { code: string; guestToken?: string }): CombatHub {
  const factory = useCombatConnectionFactory();
  const lang = useLanguage();
  const navigate = useNavigate();
  const [store] = useState(createCombatStore);
  const state = useCombatState(store);
  const [inFlight, setInFlight] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const connectionRef = useRef<CombatConnection | null>(null);

  useEffect(() => {
    const connection = factory({ guestToken, lang });
    connectionRef.current = connection;
    const api = createCombatApi(connection);
    let disposed = false;

    // The token is no good any more: forget it and ask the player to join again.
    const rejectGuest = () => {
      clearGuest(code);
      void navigate(`/join?code=${encodeURIComponent(code)}`, {
        replace: true,
        state: { notice: 'expired' },
      });
    };

    const attemptSync = async (call: () => Promise<SnapshotResult>): Promise<HubErrorCode | null> => {
      try {
        return adopt(store, await call(), () => disposed);
      } catch {
        return 'HubError';
      }
    };

    // Joins (first connection and every reconnect: the server forgets the join with the old connection).
    // `retries` is how many more times a failed call is repeated: after a reconnect the transport is alive, so
    // one retry is worth it. Without a view yet (the first join) the screen has nothing to show, so it closes.
    const join = async (retries = 0): Promise<void> => {
      const failure = await attemptSync(() => api.join(code));
      if (disposed || failure === null) {
        return;
      }

      if (guestToken && (failure === 'SessionNotFound' || failure === 'NotJoined')) {
        rejectGuest();
        return;
      }

      if (failure === 'HubError' && retries > 0) {
        return join(retries - 1);
      }

      store.update((current) =>
        current.view === null
          ? { ...withConnection(current, 'closed'), error: failure }
          : { ...withConnection(current, 'live'), error: failure },
      );
    };

    connection.on('DmSnapshot', (view) =>
      store.update((current) => applySnapshot(current, { role: 'dm', dm: view })),
    );
    connection.on('PlayerSnapshot', (view) =>
      store.update((current) => applySnapshot(current, { role: 'player', player: view })),
    );
    connection.on('LogAppended', (entries) =>
      store.update((current) => ({ ...current, log: appendLog(current.log, entries) })),
    );
    connection.onReconnecting(() => store.update((current) => withConnection(current, 'reconnecting')));
    connection.onReconnected(() => {
      void join(1);
    });
    connection.onClose(() => {
      if (disposed) {
        return;
      }

      store.update((current) => withConnection(current, 'closed'));
      if (guestToken) {
        rejectGuest();
      } else {
        void navigate('/', { replace: true, state: { notice: 'expired' } });
      }
    });

    store.update((current) => ({ ...withConnection(current, 'connecting'), error: null }));
    connection.start().then(
      () => (disposed ? undefined : join()),
      (error: unknown) => {
        if (disposed) {
          return;
        }

        // The server refuses a bad guest token or an expired DM cookie while negotiating, so `start()` rejects
        // and no `Join` ever runs: it is the same dead end as `onClose`.
        if (isRejectedCredentials(error instanceof Error ? error : undefined)) {
          store.update((current) => withConnection(current, 'closed'));
          if (guestToken) {
            rejectGuest();
          } else {
            void navigate('/', { replace: true, state: { notice: 'expired' } });
          }

          return;
        }

        store.update((current) => ({ ...withConnection(current, 'closed'), error: 'HubError' }));
      },
    );

    return () => {
      disposed = true;
      connectionRef.current = null;
      void connection.stop();
    };
  }, [factory, store, code, guestToken, lang, navigate, attempt]);

  const run = useCallback(
    async (
      call: (api: CombatApi, expectedVersion: number) => Promise<CommandResult>,
    ): Promise<CommandOutcome> => {
      const connection = connectionRef.current;
      if (!connection) {
        return { ok: false, errorCode: 'NotJoined' };
      }

      const api = createCombatApi(connection);
      // The view may be out of date or the call may have failed after the server saved it: ask for the truth.
      const refetch = async () => {
        try {
          adopt(store, await api.getSnapshot());
        } catch {
          // The connection is gone: the reconnect or close handlers take over.
        }
      };

      setInFlight((count) => count + 1);
      try {
        const result = await call(api, store.getState().version);
        if (!result.error) {
          return { ok: true };
        }

        const errorCode = result.error as CombatErrorCode;
        if (errorCode === 'Conflict') {
          await refetch();
        }

        notifyError(errorCode);
        return { ok: false, errorCode };
      } catch {
        await refetch();
        notifyError('HubError');
        return { ok: false, errorCode: 'HubError' };
      } finally {
        setInFlight((count) => count - 1);
      }
    },
    [store],
  );

  const commands = useMemo<CombatCommands>(
    () => ({
      addMonster: (input) => run((api, v) => api.addMonster(input, v)),
      rollMonsterInitiative: () => run((api, v) => api.rollMonsterInitiative(v)),
      start: () => run((api, v) => api.start(v)),
      nextTurn: () => run((api, v) => api.nextTurn(v)),
      end: () => run((api, v) => api.end(v)),
      applyDamage: (id, amount) => run((api, v) => api.applyDamage(id, amount, v)),
      heal: (id, amount) => run((api, v) => api.heal(id, amount, v)),
      setTempHp: (id, amount) => run((api, v) => api.setTempHp(id, amount, v)),
      setInitiative: (id, value) => run((api, v) => api.setInitiative(id, value, v)),
      setConditions: (id, conditions) => run((api, v) => api.setConditions(id, conditions, v)),
      reveal: (id) => run((api, v) => api.reveal(id, v)),
      remove: (id) => run((api, v) => api.remove(id, v)),
      claim: (id) => run((api, v) => api.claim(id, v)),
      renameCombatant: (id, name) => run((api, v) => api.renameCombatant(id, name, v)),
      releaseClaim: (id) => run((api, v) => api.releaseClaim(id, v)),
    }),
    [run],
  );

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  return { state, pending: inFlight > 0, commands, retry };
}
