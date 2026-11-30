import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '@/shared/i18n/en';
import { es } from '@/shared/i18n/es';
import { CONDITIONS } from './conditions';

// `Condition` is a flags enum, so OpenAPI does not list its names (spec §8.6): the client keeps them in one
// constant, and this test reads the domain's source so the two cannot drift.
const source = readFileSync(
  path.resolve(import.meta.dirname, '../../../../src/DmCompanionLive.Domain/Combat/Condition.cs'),
  'utf8',
);
const serverNames = [...source.matchAll(/^\s+([A-Z][A-Za-z]+)\s*=\s*1 << \d+,/gm)].map((match) => match[1]);

describe('CONDITIONS', () => {
  it('lists the 15 conditions of the domain, in its order', () => {
    expect(serverNames).toHaveLength(15);
    expect([...CONDITIONS]).toEqual(serverNames);
  });

  it('has a translation in English and Spanish for every condition', () => {
    expect(Object.keys(en.combat.conditions).sort()).toEqual([...CONDITIONS].sort());
    expect(Object.keys(es.combat.conditions).sort()).toEqual([...CONDITIONS].sort());
  });
});
