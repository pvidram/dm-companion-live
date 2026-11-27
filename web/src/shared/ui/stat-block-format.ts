/** +2 / −1 (with a real minus sign), as printed in stat blocks. */
export function formatBonus(value: number): string {
  return value >= 0 ? `+${value}` : `−${Math.abs(value)}`;
}

export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}
