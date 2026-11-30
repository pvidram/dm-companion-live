import { HttpError } from '@microsoft/signalr';
import { describe, expect, it } from 'vitest';
import { createFakeHub } from '@/test/fake-hub';
import { type CombatApi, createCombatApi, isRejectedCredentials, reconnectPolicy } from './combat-connection';

const delay = (previousRetryCount: number, retryReason: Error = new Error('offline')) =>
  reconnectPolicy.nextRetryDelayInMilliseconds({ previousRetryCount, elapsedMilliseconds: 0, retryReason });

describe('reconnectPolicy', () => {
  it('retries at once, then after 2, 5 and 10 seconds, then every 30 seconds for ever', () => {
    expect([0, 1, 2, 3, 4, 5, 60].map((count) => delay(count))).toEqual([
      0, 2000, 5000, 10000, 30000, 30000, 30000,
    ]);
  });

  it('gives up when the server refuses the credentials, so the screen can send the user away', () => {
    expect(delay(0, new HttpError('Unauthorized', 401))).toBeNull();
    expect(delay(1, new HttpError('Forbidden', 403))).toBeNull();
    expect(
      delay(
        2,
        new Error("Failed to complete negotiation with the server: Error: Unauthorized: Status code '401'"),
      ),
    ).toBeNull();
  });
});

describe('isRejectedCredentials', () => {
  it.each([
    [new HttpError('Unauthorized', 401), true],
    [new HttpError('Forbidden', 403), true],
    [new HttpError('Server error', 500), false],
    [
      new Error("Failed to complete negotiation with the server: Error: Unauthorized: Status code '401'"),
      true,
    ],
    [new Error("Failed to start the connection: Error: Forbidden: Status code '403'"), true],
    [new Error('Unauthorized'), true],
    [new Error('Forbidden'), true],
    [new Error('Failed to fetch'), false],
    [new Error('Timeout of 4010 ms exceeded; connection 4031 lost'), false],
    [new Error('offset 401 is out of range'), false],
    [undefined, false],
  ])('classifies %o as %s', (error, expected) => {
    expect(isRejectedCredentials(error)).toBe(expected);
  });
});

describe('createCombatApi', () => {
  const id = 'aaaaaaaa-0000-0000-0000-000000000001';

  type ApiCall = (api: CombatApi) => Promise<unknown>;

  // name, call, hub method, arguments the server receives
  const cases: [string, ApiCall, string, unknown[]][] = [
    ['join', (api) => api.join('K7M2QX'), 'Join', ['K7M2QX']],
    ['getSnapshot', (api) => api.getSnapshot(), 'GetSnapshot', []],
    [
      'addMonster',
      (api) => api.addMonster({ source: { srdSlug: 'owlbear' }, count: 2, rollHp: false, isHidden: true }, 5),
      'AddMonster',
      [{ source: { srdSlug: 'owlbear' }, count: 2, rollHp: false, isHidden: true }, 5],
    ],
    ['rollMonsterInitiative', (api) => api.rollMonsterInitiative(5), 'RollMonsterInitiative', [5]],
    ['start', (api) => api.start(5), 'Start', [5]],
    ['nextTurn', (api) => api.nextTurn(5), 'NextTurn', [5]],
    ['end', (api) => api.end(5), 'End', [5]],
    ['applyDamage', (api) => api.applyDamage(id, 4, 5), 'ApplyDamage', [id, 4, 5]],
    ['heal', (api) => api.heal(id, 4, 5), 'Heal', [id, 4, 5]],
    ['setTempHp', (api) => api.setTempHp(id, 4, 5), 'SetTempHp', [id, 4, 5]],
    ['setInitiative', (api) => api.setInitiative(id, 17, 5), 'SetInitiative', [id, 17, 5]],
    [
      'setConditions',
      (api) => api.setConditions(id, ['Poisoned'], 5),
      'SetConditions',
      [id, ['Poisoned'], 5],
    ],
    ['reveal', (api) => api.reveal(id, 5), 'Reveal', [id, 5]],
    ['remove', (api) => api.remove(id, 5), 'Remove', [id, 5]],
    ['claim', (api) => api.claim(id, 5), 'Claim', [id, 5]],
    [
      'renameCombatant',
      (api) => api.renameCombatant(id, 'Orc chief', 5),
      'RenameCombatant',
      [id, 'Orc chief', 5],
    ],
    ['releaseClaim', (api) => api.releaseClaim(id, 5), 'ReleaseClaim', [id, 5]],
  ];

  it.each(cases)(
    '%s invokes the hub method with positional arguments and the expected version last',
    async (_name, call, method, args) => {
      const hub = createFakeHub();
      hub.reply(method, () => ({ error: null, version: 6, succeeded: true }));
      const connection = hub.factory({ lang: 'en' });

      await call(createCombatApi(connection));

      expect(hub.callsTo(method)).toEqual([{ method, args }]);
    },
  );
});
