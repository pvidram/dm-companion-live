import { useTranslation } from 'react-i18next';
import type { DmCombatant, DmView } from '@/shared/api/types';
import { cn } from '@/shared/ui/cn';

export interface InitiativeListProps {
  view: DmView;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function InitiativeList({ view, selectedId, onSelect }: InitiativeListProps) {
  const { t } = useTranslation();
  if (view.combatants.length === 0) {
    return (
      <p className="rounded-md border border-border bg-card p-4 text-muted-foreground">
        {t('dmCombat.empty')}
      </p>
    );
  }

  return (
    <ol aria-label={t('dmCombat.initiativeOrder')} className="space-y-1">
      {view.combatants.map((combatant) => (
        <InitiativeRow
          key={combatant.id}
          combatant={combatant}
          current={combatant.id === view.currentTurnId}
          selected={combatant.id === selectedId}
          onSelect={onSelect}
        />
      ))}
    </ol>
  );
}

function InitiativeRow({
  combatant: c,
  current,
  selected,
  onSelect,
}: {
  combatant: DmCombatant;
  current: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const markers: string[] = [];
  if (c.isHidden) {
    markers.push(t('dmCombat.hidden'));
  }

  if (c.isDefeated) {
    markers.push(t('dmCombat.defeated'));
  }

  // `claimedBy` is sent as null when free; the name is missing for claims made before names were stored.
  if (c.claimedBy != null) {
    markers.push(
      c.claimedByName ? t('dmCombat.claimedBy', { name: c.claimedByName }) : t('dmCombat.claimed'),
    );
  }

  return (
    <li
      aria-current={current ? 'true' : undefined}
      className={cn(
        'rounded-md border',
        current ? 'border-primary bg-accent' : 'border-border bg-card',
        c.isDefeated && 'opacity-60',
        selected && 'ring-2 ring-ring',
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(c.id)}
        className="grid w-full grid-cols-[2.5rem_1fr_auto] items-center gap-2 px-3 py-2 text-left"
      >
        <span className="text-center font-display text-xl text-primary">{c.initiative ?? '–'}</span>
        <span>
          <span className="block font-medium">{c.name}</span>
          <span className="flex flex-wrap gap-1 text-xs text-muted-foreground">
            {markers.map((marker) => (
              <span key={marker} className="rounded border border-border px-1">
                {marker}
              </span>
            ))}
            {c.conditions.map((condition) => (
              <span key={condition} className="rounded bg-muted px-1">
                {t(`combat.conditions.${condition}`, { defaultValue: condition })}
              </span>
            ))}
          </span>
        </span>
        <span className="text-right text-sm">
          <span className="block">{`${t('monsters.ac')} ${c.ac}`}</span>
          <span className="block">
            {t('dmCombat.hpOf', { current: c.currentHp, max: c.maxHp })}
            {c.tempHp > 0 ? ` ${t('dmCombat.tempHp', { temp: c.tempHp })}` : ''}
          </span>
        </span>
      </button>
    </li>
  );
}
