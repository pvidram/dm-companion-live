import type { CommandOutcome } from './hub/use-combat-hub';

/** A hit-point amount typed by the DM: whole, not negative, up to six digits. `null` when it is not one. */
export const parseAmount = (text: string): number | null =>
  /^\d{1,6}$/.test(text.trim()) ? Number(text) : null;

/** An initiative typed by the DM: whole, may be negative, up to three digits. `null` when it is not one. */
export const parseInitiative = (text: string): number | null =>
  /^-?\d{1,3}$/.test(text.trim()) ? Number(text) : null;

/** Runs an amount command (damage, heal, temp HP) for a combatant. `null` without a valid amount: nothing is sent. */
export async function withAmount(
  amount: number | null,
  combatantId: string,
  action: (combatantId: string, amount: number) => Promise<CommandOutcome>,
): Promise<CommandOutcome | null> {
  return amount === null ? null : action(combatantId, amount);
}
