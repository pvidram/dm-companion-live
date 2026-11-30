import {
  HttpError,
  HubConnectionBuilder,
  type IRetryPolicy,
  LogLevel,
  type RetryContext,
} from '@microsoft/signalr';
import type { Language } from '@/shared/i18n';
import type {
  AddMonsterInput,
  CommandResult,
  DmView,
  LogEntry,
  PlayerView,
  SnapshotResult,
} from '@/shared/api/types';

/** Messages the server pushes (`ICombatClient` in the API). */
export interface ServerMessages {
  DmSnapshot: DmView;
  PlayerSnapshot: PlayerView;
  LogAppended: LogEntry[];
}

/** The part of a SignalR connection the app uses: small enough to fake in tests. */
export interface CombatConnection {
  start(): Promise<void>;
  stop(): Promise<void>;
  invoke<T>(method: string, ...args: unknown[]): Promise<T>;
  on<K extends keyof ServerMessages>(message: K, handler: (payload: ServerMessages[K]) => void): void;
  onReconnecting(handler: () => void): void;
  onReconnected(handler: () => void): void;
  /** The connection ended for good: the server closed it, reconnecting gave up, or `stop()` was called. */
  onClose(handler: (error?: Error) => void): void;
}

export interface CombatConnectionOptions {
  /** A guest's token; the DM authenticates with its cookie and passes none. */
  guestToken?: string;
  /** Language of the SRD monster names the server creates (`?lang=`). */
  lang: Language;
}

export type CombatConnectionFactory = (options: CombatConnectionOptions) => CombatConnection;

const RECONNECT_DELAYS_MS = [0, 2_000, 5_000, 10_000];
const RECONNECT_STEADY_MS = 30_000;

/**
 * Whether the server refused the credentials (an expired guest token or DM cookie). SignalR reports a failed
 * negotiation as an `HttpError` (with the status) or as a plain `Error` whose message carries it as
 * `Status code '401'`; some paths only say `Unauthorized` or `Forbidden`.
 */
export function isRejectedCredentials(reason: Error | undefined): boolean {
  if (reason === undefined) {
    return false;
  }

  if (reason instanceof HttpError && (reason.statusCode === 401 || reason.statusCode === 403)) {
    return true;
  }

  return /Status code '(401|403)'|\b(Unauthorized|Forbidden)\b/.test(reason.message);
}

/**
 * Reconnect immediately, then after 2, 5 and 10 seconds, then every 30 seconds for ever, except when the server
 * refuses the credentials (an expired guest token or DM cookie): retrying cannot help, so the client reports
 * the connection as closed and the screen sends the user away.
 */
export const reconnectPolicy: IRetryPolicy = {
  nextRetryDelayInMilliseconds(context: RetryContext): number | null {
    if (isRejectedCredentials(context.retryReason)) {
      return null;
    }

    return RECONNECT_DELAYS_MS[context.previousRetryCount] ?? RECONNECT_STEADY_MS;
  },
};

/** The real connection to `/hubs/combat`. The DM's cookie travels by itself; a guest passes its token. */
export const createSignalrConnection: CombatConnectionFactory = ({ guestToken, lang }) => {
  const connection = new HubConnectionBuilder()
    .withUrl(`/hubs/combat?lang=${lang}`, guestToken ? { accessTokenFactory: () => guestToken } : {})
    .withAutomaticReconnect(reconnectPolicy)
    .configureLogging(LogLevel.Warning)
    .build();

  return {
    start: () => connection.start(),
    stop: () => connection.stop(),
    invoke<T>(method: string, ...args: unknown[]) {
      return connection.invoke<T>(method, ...args);
    },
    on(message, handler) {
      connection.on(message, handler);
    },
    onReconnecting: (handler) => connection.onreconnecting(() => handler()),
    onReconnected: (handler) => connection.onreconnected(() => handler()),
    onClose: (handler) => connection.onclose((error) => handler(error)),
  };
};

/** One typed method per hub method; every command takes the `expectedVersion` of the latest view last. */
export interface CombatApi {
  join(code: string): Promise<SnapshotResult>;
  getSnapshot(): Promise<SnapshotResult>;
  addMonster(input: AddMonsterInput, expectedVersion: number): Promise<CommandResult>;
  rollMonsterInitiative(expectedVersion: number): Promise<CommandResult>;
  start(expectedVersion: number): Promise<CommandResult>;
  nextTurn(expectedVersion: number): Promise<CommandResult>;
  end(expectedVersion: number): Promise<CommandResult>;
  applyDamage(combatantId: string, amount: number, expectedVersion: number): Promise<CommandResult>;
  heal(combatantId: string, amount: number, expectedVersion: number): Promise<CommandResult>;
  setTempHp(combatantId: string, amount: number, expectedVersion: number): Promise<CommandResult>;
  setInitiative(combatantId: string, value: number, expectedVersion: number): Promise<CommandResult>;
  setConditions(
    combatantId: string,
    conditions: readonly string[],
    expectedVersion: number,
  ): Promise<CommandResult>;
  reveal(combatantId: string, expectedVersion: number): Promise<CommandResult>;
  remove(combatantId: string, expectedVersion: number): Promise<CommandResult>;
  claim(combatantId: string, expectedVersion: number): Promise<CommandResult>;
  renameCombatant(combatantId: string, name: string, expectedVersion: number): Promise<CommandResult>;
  releaseClaim(combatantId: string, expectedVersion: number): Promise<CommandResult>;
}

export function createCombatApi(connection: CombatConnection): CombatApi {
  const command = (method: string, ...args: unknown[]) => connection.invoke<CommandResult>(method, ...args);
  return {
    join: (code) => connection.invoke<SnapshotResult>('Join', code),
    getSnapshot: () => connection.invoke<SnapshotResult>('GetSnapshot'),
    addMonster: (input, v) => command('AddMonster', input, v),
    rollMonsterInitiative: (v) => command('RollMonsterInitiative', v),
    start: (v) => command('Start', v),
    nextTurn: (v) => command('NextTurn', v),
    end: (v) => command('End', v),
    applyDamage: (id, amount, v) => command('ApplyDamage', id, amount, v),
    heal: (id, amount, v) => command('Heal', id, amount, v),
    setTempHp: (id, amount, v) => command('SetTempHp', id, amount, v),
    setInitiative: (id, value, v) => command('SetInitiative', id, value, v),
    setConditions: (id, conditions, v) => command('SetConditions', id, conditions, v),
    reveal: (id, v) => command('Reveal', id, v),
    remove: (id, v) => command('Remove', id, v),
    claim: (id, v) => command('Claim', id, v),
    renameCombatant: (id, name, v) => command('RenameCombatant', id, name, v),
    releaseClaim: (id, v) => command('ReleaseClaim', id, v),
  };
}
