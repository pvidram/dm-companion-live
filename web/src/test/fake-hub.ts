import type {
  CombatConnection,
  CombatConnectionFactory,
  CombatConnectionOptions,
  ServerMessages,
} from '@/features/combat/hub/combat-connection';

export type Reply = (...args: unknown[]) => unknown;

/** A hub connection that never touches the network: tests script its answers and push server messages. */
export class FakeCombatConnection implements CombatConnection {
  readonly calls: { method: string; args: unknown[] }[] = [];
  started = false;
  stopped = false;
  /** When set, `start()` rejects with it (the server refused the negotiation). */
  startError: Error | null = null;
  private readonly messages = new Map<string, ((payload: unknown) => void)[]>();
  private readonly reconnectingHandlers: (() => void)[] = [];
  private readonly reconnectedHandlers: (() => void)[] = [];
  private readonly closeHandlers: ((error?: Error) => void)[] = [];

  constructor(
    readonly options: CombatConnectionOptions,
    private readonly replies: Map<string, Reply>,
  ) {}

  start(): Promise<void> {
    this.started = true;
    return this.startError ? Promise.reject(this.startError) : Promise.resolve();
  }

  stop(): Promise<void> {
    this.stopped = true;
    return Promise.resolve();
  }

  async invoke<T>(method: string, ...args: unknown[]): Promise<T> {
    this.calls.push({ method, args });
    const reply = this.replies.get(method);
    if (!reply) {
      throw new Error(`The fake hub has no reply for ${method}.`);
    }

    return (await reply(...args)) as T;
  }

  on<K extends keyof ServerMessages>(message: K, handler: (payload: ServerMessages[K]) => void): void {
    const handlers = this.messages.get(message) ?? [];
    handlers.push(handler as (payload: unknown) => void);
    this.messages.set(message, handlers);
  }

  onReconnecting(handler: () => void): void {
    this.reconnectingHandlers.push(handler);
  }

  onReconnected(handler: () => void): void {
    this.reconnectedHandlers.push(handler);
  }

  onClose(handler: (error?: Error) => void): void {
    this.closeHandlers.push(handler);
  }

  /** A message pushed by the server (wrap the call in `act`). */
  emit<K extends keyof ServerMessages>(message: K, payload: ServerMessages[K]): void {
    this.messages.get(message)?.forEach((handler) => handler(payload));
  }

  reconnecting(): void {
    this.reconnectingHandlers.forEach((handler) => handler());
  }

  reconnected(): void {
    this.reconnectedHandlers.forEach((handler) => handler());
  }

  close(error?: Error): void {
    this.closeHandlers.forEach((handler) => handler(error));
  }
}

/** A factory that hands out fake connections sharing one table of scripted replies. */
export function createFakeHub() {
  const replies = new Map<string, Reply>();
  const connections: FakeCombatConnection[] = [];
  let startError: Error | null = null;
  const factory: CombatConnectionFactory = (options) => {
    const connection = new FakeCombatConnection(options, replies);
    connection.startError = startError;
    connections.push(connection);
    return connection;
  };

  return {
    factory,
    connections,
    /** The newest connection: the one the screen is using. */
    get connection(): FakeCombatConnection {
      const latest = connections.at(-1);
      if (!latest) {
        throw new Error('No hub connection was created yet.');
      }

      return latest;
    },
    /** Makes `start()` reject on the connections created from now on. */
    failStart(error: Error): void {
      startError = error;
    },
    /** Scripts the answer to a hub method; a value, a promise, or a function that throws. */
    reply(method: string, reply: Reply): void {
      replies.set(method, reply);
    },
    callsTo(method: string) {
      return connections.flatMap((connection) => connection.calls).filter((call) => call.method === method);
    },
  };
}
