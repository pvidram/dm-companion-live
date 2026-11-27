import { z } from 'zod';

/** Validation messages are i18n keys; forms translate them. Rules mirror the domain; the server stays the authority. */
export const nameRule = z
  .string()
  .trim()
  .min(1, { error: 'validation.name' })
  .max(80, { error: 'validation.name' });

export function wholeNumber({
  min,
  max = 2_147_483_647,
  message,
}: {
  min: number;
  max?: number;
  message: string;
}) {
  return z
    .number({ error: 'validation.wholeNumber' })
    .int({ error: 'validation.wholeNumber' })
    .min(min, { error: message })
    .max(max, { error: message });
}

const DICE = /^(\d{1,3})d(\d{1,2})(?:([+-])(\d{1,4}))?$/;
const SIDES = new Set([4, 6, 8, 10, 12, 20]);

/** Same grammar as the domain's HpFormula: 1–100 dice of d4–d20 and a modifier up to ±1000. */
export function isHpFormula(text: string): boolean {
  const match = DICE.exec(text.replace(/\s+/g, '').replace(/−/g, '-').toLowerCase());
  if (!match) {
    return false;
  }

  const count = Number(match[1]);
  const sides = Number(match[2]);
  const modifier = match[4] ? Number(match[4]) : 0;
  return count >= 1 && count <= 100 && SIDES.has(sides) && modifier <= 1000;
}

export const hpFormulaRule = z
  .string()
  .trim()
  .refine((value) => value === '' || isHpFormula(value), { error: 'validation.hpFormula' });

export const notesRule = z.string().max(2000, { error: 'validation.notes' });

/** Blank text is sent as null. */
export function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}
