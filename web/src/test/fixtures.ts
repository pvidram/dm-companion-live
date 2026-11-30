import type { SrdMonster, SrdSummary } from '@/shared/api/types';

export const owlbearSummary: SrdSummary = {
  slug: 'owlbear',
  name: 'Owlbear',
  type: 'Monstrosity',
  sizes: ['Large'],
  cr: '3',
  ac: 13,
  hpAverage: 59,
  isFavorite: false,
};

export const goblinSummary: SrdSummary = {
  slug: 'goblin-warrior',
  name: 'Goblin Warrior',
  type: 'Fey',
  sizes: ['Small'],
  cr: '1/4',
  ac: 15,
  hpAverage: 10,
  isFavorite: false,
};

export const owlbear: SrdMonster = {
  slug: 'owlbear',
  name: 'Owlbear',
  type: 'Monstrosity',
  sizes: ['Large'],
  cr: '3',
  ac: 13,
  hpAverage: 59,
  hpFormula: '7d10+21',
  initiativeBonus: 1,
  abilities: [20, 12, 17, 3, 12, 7],
  isFavorite: false,
  statBlock: {
    subtitle: 'Large Monstrosity, Unaligned',
    details: [{ label: 'Speed', text: '40 ft., Climb 40 ft.' }],
    sections: [
      { kind: 'Actions', entries: [{ name: 'Multiattack', text: 'The owlbear makes two Rend attacks.' }] },
    ],
  },
};
