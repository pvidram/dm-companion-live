import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { owlbear } from '@/test/fixtures';
import { StatBlock } from './stat-block';

describe('StatBlock', () => {
  it('prints numbers, abilities with modifiers, details and translated sections', () => {
    render(
      <StatBlock
        name={owlbear.name}
        subtitle={owlbear.statBlock.subtitle}
        ac={owlbear.ac}
        hpAverage={owlbear.hpAverage}
        hpFormula={owlbear.hpFormula}
        initiativeBonus={owlbear.initiativeBonus}
        abilities={owlbear.abilities}
        details={owlbear.statBlock.details}
        sections={owlbear.statBlock.sections}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Owlbear' })).toBeInTheDocument();
    expect(screen.getByText('59 (7d10+21)')).toBeInTheDocument();
    expect(screen.getByText('20 (+5)')).toBeInTheDocument();
    expect(screen.getByText('3 (−4)')).toBeInTheDocument();
    expect(screen.getByText('40 ft., Climb 40 ft.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Actions' })).toBeInTheDocument();
    expect(screen.getByText('Multiattack.')).toBeInTheDocument();
  });

  it('names each block by its own heading, so several can share a page', () => {
    render(
      <>
        <StatBlock name="Owlbear" subtitle="Large Monstrosity" ac={13} hpAverage={59} initiativeBonus={1} />
        <StatBlock name="Goblin Warrior" subtitle="Small Fey" ac={15} hpAverage={10} initiativeBonus={2} />
      </>,
    );

    expect(screen.getByRole('article', { name: 'Owlbear' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Goblin Warrior' })).toBeInTheDocument();
    const ids = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.id);
    expect(new Set(ids).size).toBe(2);
  });
});
