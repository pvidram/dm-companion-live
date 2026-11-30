/**
 * The 15 conditions of the SRD, as the server names them (the domain's `Condition` flags, in its order).
 * OpenAPI cannot list a flags enum's names, so they live here; `conditions.test.ts` checks them against
 * `Condition.cs`.
 */
export const CONDITIONS = [
  'Blinded',
  'Charmed',
  'Deafened',
  'Exhaustion',
  'Frightened',
  'Grappled',
  'Incapacitated',
  'Invisible',
  'Paralyzed',
  'Petrified',
  'Poisoned',
  'Prone',
  'Restrained',
  'Stunned',
  'Unconscious',
] as const;

export type ConditionName = (typeof CONDITIONS)[number];
