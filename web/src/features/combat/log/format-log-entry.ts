import type { TFunction } from 'i18next';
import type { LogEntry } from '@/shared/api/types';

function conditionList(raw: string | undefined, t: TFunction): string {
  if (raw === undefined || raw === 'None') {
    return t('combat.log.noConditions');
  }

  return raw
    .split(', ')
    .map((name) => t(`combat.conditions.${name}`, { defaultValue: name }))
    .join(', ');
}

/**
 * A log entry as a sentence in the UI language. Entries carry a type and parameters (the server never sends
 * prose); an unknown type prints as itself. Everything interpolated is plain text: React escapes it, and
 * nothing here renders HTML.
 */
export function formatLogEntry(entry: LogEntry, t: TFunction): string {
  const p = entry.parameters;
  const values = {
    actor: entry.actor,
    name: p.name ?? '?',
    amount: p.amount ?? '',
    value: p.value ?? '',
    round: p.round ?? '',
    baseName: p.baseName ?? p.name ?? '?',
    previousName: p.previousName ?? '?',
    guestName: p.guestName ?? '',
  };

  switch (entry.type) {
    case 'MonstersAdded':
      return t('combat.log.MonstersAdded', { ...values, count: Number(p.count ?? 1) });
    case 'DamageApplied':
    case 'InitiativeSet':
    case 'MonsterInitiativeRolled':
    case 'CombatStarted':
    case 'TurnAdvanced':
    case 'CharacterClaimed':
    case 'Revealed':
    case 'Removed':
    case 'CombatEnded':
    case 'CombatantRenamed':
      return t(`combat.log.${entry.type}`, values);
    case 'Healed':
    case 'TempHpSet':
      // Players are not told how much a monster healed: the amount is missing from their copy.
      return t(
        p.amount === undefined ? `combat.log.${entry.type}NoAmount` : `combat.log.${entry.type}`,
        values,
      );
    case 'ConditionsSet':
      return t('combat.log.ConditionsSet', { ...values, conditions: conditionList(p.conditions, t) });
    case 'ClaimReleased':
      return t(p.guestName ? 'combat.log.ClaimReleased' : 'combat.log.ClaimReleasedNoName', values);
    default:
      return entry.type;
  }
}
