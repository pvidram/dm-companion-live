import { describe, expect, it, vi } from 'vitest';
import { parseAmount, parseInitiative, withAmount } from './amounts';

describe('parseAmount', () => {
  it('accepts up to six digits and nothing else', () => {
    expect(parseAmount('5')).toBe(5);
    expect(parseAmount(' 12 ')).toBe(12);
    expect(parseAmount('999999')).toBe(999999);
    for (const text of ['', '-1', '1.5', 'x', '1000000']) {
      expect(parseAmount(text)).toBeNull();
    }
  });
});

describe('parseInitiative', () => {
  it('accepts up to three digits, negative too', () => {
    expect(parseInitiative('18')).toBe(18);
    expect(parseInitiative('-2')).toBe(-2);
    for (const text of ['', '1000', '1.5', 'x']) {
      expect(parseInitiative(text)).toBeNull();
    }
  });
});

describe('withAmount', () => {
  it('does nothing without a valid amount', async () => {
    const action = vi.fn();

    await expect(withAmount(null, 'id', action)).resolves.toBeNull();

    expect(action).not.toHaveBeenCalled();
  });

  it('runs the action with the combatant and the amount, and returns its outcome', async () => {
    const action = vi.fn().mockResolvedValue({ ok: true });

    await expect(withAmount(4, 'id', action)).resolves.toEqual({ ok: true });

    expect(action).toHaveBeenCalledWith('id', 4);
  });
});
