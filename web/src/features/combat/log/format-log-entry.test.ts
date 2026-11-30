import { describe, expect, it } from 'vitest';
import { i18n } from '@/shared/i18n';
import { logEntry } from '@/test/combat-fixtures';
import { formatLogEntry } from './format-log-entry';

const lyra = { combatantId: 'a', name: 'Lyra', kind: 'Pc' };
const orc = { combatantId: 'b', name: 'Orc', kind: 'Monster' };

// type, actor, parameters, English, Spanish
const cases: [string, string, Record<string, string>, string, string][] = [
  ['MonstersAdded', 'DM', { ...orc, baseName: 'Orc', count: '1' }, 'DM added Orc', 'DM añadió Orc'],
  ['MonstersAdded', 'DM', { ...orc, baseName: 'Orc', count: '3' }, 'DM added 3 × Orc', 'DM añadió 3 × Orc'],
  ['DamageApplied', 'DM', { ...lyra, amount: '7' }, 'DM dealt 7 damage to Lyra', 'DM hizo 7 de daño a Lyra'],
  ['Healed', 'Ana', { ...lyra, amount: '4' }, 'Ana healed Lyra for 4 HP', 'Ana curó a Lyra 4 PG'],
  ['Healed', 'DM', orc, 'DM healed Orc', 'DM curó a Orc'],
  [
    'TempHpSet',
    'DM',
    { ...lyra, amount: '5' },
    "DM set Lyra's temporary HP to 5",
    'DM fijó los PG temporales de Lyra en 5',
  ],
  ['TempHpSet', 'DM', orc, 'DM gave Orc temporary HP', 'DM dio PG temporales a Orc'],
  [
    'InitiativeSet',
    'Ana',
    { ...lyra, value: '17' },
    "Ana set Lyra's initiative to 17",
    'Ana fijó la iniciativa de Lyra en 17',
  ],
  [
    'MonsterInitiativeRolled',
    'DM',
    {},
    'DM rolled initiative for the monsters',
    'DM tiró la iniciativa de los monstruos',
  ],
  [
    'CombatStarted',
    'DM',
    lyra,
    'The combat started. Lyra goes first.',
    'Empezó el combate. Actúa primero Lyra.',
  ],
  ['TurnAdvanced', 'DM', { ...orc, round: '2' }, "Round 2: it is Orc's turn", 'Ronda 2: turno de Orc'],
  ['CharacterClaimed', 'Ana', lyra, 'Ana is now playing Lyra', 'Ana juega ahora con Lyra'],
  [
    'ConditionsSet',
    'DM',
    { ...lyra, conditions: 'Poisoned, Prone' },
    "DM set Lyra's conditions: Poisoned, Prone",
    'DM fijó las condiciones de Lyra: Envenenado, Tumbado',
  ],
  [
    'ConditionsSet',
    'DM',
    { ...lyra, conditions: 'None' },
    "DM set Lyra's conditions: none",
    'DM fijó las condiciones de Lyra: ninguna',
  ],
  ['Revealed', 'DM', orc, 'DM revealed Orc', 'DM reveló a Orc'],
  ['Removed', 'DM', orc, 'DM removed Orc from the combat', 'DM quitó a Orc del combate'],
  ['CombatEnded', 'DM', {}, 'The combat ended', 'El combate terminó'],
  [
    'CombatantRenamed',
    'DM',
    { ...orc, name: 'Orc chief', previousName: 'Orc' },
    'DM renamed Orc to Orc chief',
    'DM cambió el nombre de Orc a Orc chief',
  ],
  [
    'ClaimReleased',
    'DM',
    { ...lyra, guestName: 'Ana' },
    'DM freed Lyra, who was played by Ana',
    'DM liberó a Lyra, que llevaba Ana',
  ],
  ['ClaimReleased', 'DM', lyra, 'DM freed Lyra', 'DM liberó a Lyra'],
];

describe('formatLogEntry', () => {
  it.each(cases)('%s (%#) in English', (type, actor, parameters, english) => {
    expect(formatLogEntry(logEntry(1, type, parameters, actor), i18n.getFixedT('en'))).toBe(english);
  });

  it.each(cases)('%s (%#) in Spanish', (type, actor, parameters, _english, spanish) => {
    expect(formatLogEntry(logEntry(1, type, parameters, actor), i18n.getFixedT('es'))).toBe(spanish);
  });

  it('prints the raw type of an event it does not know', () => {
    expect(formatLogEntry(logEntry(1, 'SomethingNew'), i18n.getFixedT('en'))).toBe('SomethingNew');
  });

  it('keeps names as plain text: nothing is interpreted', () => {
    const text = formatLogEntry(
      logEntry(1, 'CharacterClaimed', { ...lyra }, '<img src=x onerror=alert(1)>'),
      i18n.getFixedT('en'),
    );

    expect(text).toBe('<img src=x onerror=alert(1)> is now playing Lyra');
  });
});
