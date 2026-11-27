import { z } from 'zod';
import { nameRule, wholeNumber } from '@/shared/forms/rules';

export const tableSchema = z.object({ name: nameRule });
export type TableValues = z.infer<typeof tableSchema>;

export const characterSchema = z.object({
  name: nameRule,
  maxHp: wholeNumber({ min: 1, message: 'validation.maxHp' }),
  ac: wholeNumber({ min: 0, message: 'validation.ac' }),
  dexModifier: wholeNumber({ min: -30, max: 30, message: 'validation.bonus' }),
});
export type CharacterValues = z.infer<typeof characterSchema>;
