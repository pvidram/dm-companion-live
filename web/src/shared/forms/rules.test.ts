import { describe, expect, it } from 'vitest';
import { hpFormulaRule, isHpFormula, nameRule, optionalText, wholeNumber } from './rules';

describe('isHpFormula', () => {
  it.each(['2d8+2', '20d10 + 40', '1d4 − 1', '3D6', '100d20-1000'])('accepts %s', (text) => {
    expect(isHpFormula(text)).toBe(true);
  });

  it.each(['', 'd6', '0d6', '101d6', '2d7', '2d6+1001', '2d6+', 'abc', '2d6\t+1'])('rejects %s', (text) => {
    expect(isHpFormula(text)).toBe(false);
  });
});

describe('rules', () => {
  it('trims names and rejects blank or long ones', () => {
    expect(nameRule.parse('  Lyra ')).toBe('Lyra');
    expect(nameRule.safeParse('   ').error?.issues[0]?.message).toBe('validation.name');
    expect(nameRule.safeParse('a'.repeat(81)).success).toBe(false);
  });

  it('wants whole numbers within range', () => {
    const maxHp = wholeNumber({ min: 1, message: 'validation.maxHp' });

    expect(maxHp.safeParse(Number.NaN).error?.issues[0]?.message).toBe('validation.wholeNumber');
    expect(maxHp.safeParse(1.5).error?.issues[0]?.message).toBe('validation.wholeNumber');
    expect(maxHp.safeParse(0).error?.issues[0]?.message).toBe('validation.maxHp');
    expect(maxHp.parse(30)).toBe(30);
  });

  it('allows an empty hit dice formula', () => {
    expect(hpFormulaRule.parse('')).toBe('');
    expect(hpFormulaRule.safeParse('2d7').error?.issues[0]?.message).toBe('validation.hpFormula');
    expect(optionalText('  ')).toBeNull();
    expect(optionalText(' 4d8+12 ')).toBe('4d8+12');
  });
});
