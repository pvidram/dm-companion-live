import { z } from 'zod';
import type { Template, TemplateInput } from '@/shared/api/types';
import { hpFormulaRule, nameRule, notesRule, optionalText, wholeNumber } from '@/shared/forms/rules';

export const templateSchema = z.object({
  name: nameRule,
  maxHp: wholeNumber({ min: 1, message: 'validation.maxHp' }),
  ac: wholeNumber({ min: 0, message: 'validation.ac' }),
  initiativeBonus: wholeNumber({ min: -30, max: 30, message: 'validation.bonus' }),
  hpFormula: hpFormulaRule,
  notes: notesRule,
});
export type TemplateValues = z.infer<typeof templateSchema>;

export const emptyTemplate: TemplateValues = {
  name: '',
  maxHp: 10,
  ac: 10,
  initiativeBonus: 0,
  hpFormula: '',
  notes: '',
};

export function toTemplateInput(values: TemplateValues): TemplateInput {
  return {
    name: values.name,
    maxHp: values.maxHp,
    ac: values.ac,
    initiativeBonus: values.initiativeBonus,
    hpFormula: optionalText(values.hpFormula),
    notes: optionalText(values.notes),
  };
}

export function toTemplateValues(template: Template): TemplateValues {
  return {
    name: template.name,
    maxHp: template.maxHp,
    ac: template.ac,
    initiativeBonus: template.initiativeBonus,
    hpFormula: template.hpFormula ?? '',
    notes: template.notes,
  };
}
