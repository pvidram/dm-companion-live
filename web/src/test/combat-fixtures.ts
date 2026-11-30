import type {
  CommandResult,
  DmCombatant,
  DmView,
  LogEntry,
  PlayerCombatant,
  PlayerView,
  SnapshotResult,
} from '@/shared/api/types';

export const CODE = 'K7M2QX';
export const SESSION_ID = '55555555-0000-0000-0000-000000000001';

export const lyra: DmCombatant = {
  id: 'aaaaaaaa-0000-0000-0000-000000000001',
  kind: 'Pc',
  name: 'Lyra',
  initiative: 18,
  maxHp: 20,
  currentHp: 20,
  tempHp: 0,
  ac: 15,
  conditions: [],
  isHidden: false,
  isDefeated: false,
  claimedBy: null,
  claimedByName: null,
  initiativeBonus: 2,
  sourceKind: 'None',
  sourceId: null,
};

export const orc: DmCombatant = {
  id: 'bbbbbbbb-0000-0000-0000-000000000002',
  kind: 'Monster',
  name: 'Orc',
  initiative: 12,
  maxHp: 15,
  currentHp: 15,
  tempHp: 0,
  ac: 13,
  conditions: [],
  isHidden: false,
  isDefeated: false,
  claimedBy: null,
  claimedByName: null,
  initiativeBonus: 1,
  sourceKind: 'Srd',
  sourceId: 'orc',
};

/** Lyra has the turn, round 1, version 5. */
export function dmView(overrides: Partial<DmView> = {}): DmView {
  return {
    sessionId: SESSION_ID,
    joinCode: CODE,
    status: 'Active',
    round: 1,
    currentTurnId: lyra.id,
    version: 5,
    combatants: [lyra, orc],
    ...overrides,
  };
}

export const playerLyra: PlayerCombatant = {
  id: lyra.id,
  kind: 'Pc',
  name: 'Lyra',
  initiative: 18,
  maxHp: 20,
  currentHp: 20,
  tempHp: 0,
  band: null,
  conditions: [],
  isDefeated: false,
  isClaimed: false,
  isMine: false,
};

export const playerOrc: PlayerCombatant = {
  id: orc.id,
  kind: 'Monster',
  name: 'Orc',
  initiative: 12,
  maxHp: null,
  currentHp: null,
  tempHp: null,
  band: 'Unhurt',
  conditions: [],
  isDefeated: false,
  isClaimed: false,
  isMine: false,
};

/** Lyra has the turn, round 1, version 5; nobody has claimed anything. */
export function playerView(overrides: Partial<PlayerView> = {}): PlayerView {
  return {
    sessionId: SESSION_ID,
    status: 'Active',
    round: 1,
    currentTurnId: lyra.id,
    version: 5,
    combatants: [playerLyra, playerOrc],
    ...overrides,
  };
}

// The server sends `null` for the absent half of a snapshot; the generated types call it optional. Fixtures
// leave it out, and the client checks `!= null`, so both look the same to it.
export const dmSnapshot = (view: DmView = dmView(), log: LogEntry[] = []): SnapshotResult => ({
  error: null,
  dm: view,
  log,
  succeeded: true,
});

export const playerSnapshot = (view: PlayerView = playerView(), log: LogEntry[] = []): SnapshotResult => ({
  error: null,
  player: view,
  log,
  succeeded: true,
});

export const snapshotFailure = (error: string): SnapshotResult => ({ error, log: [], succeeded: false });

export const commandOk = (version: number): CommandResult => ({ error: null, version, succeeded: true });

export const commandFailure = (error: string, version: number): CommandResult => ({
  error,
  version,
  succeeded: false,
});

export function logEntry(
  version: number,
  type: string,
  parameters: Record<string, string> = {},
  actor = 'DM',
): LogEntry {
  return { version, at: '2026-11-30T10:00:00Z', actor, type, parameters };
}
