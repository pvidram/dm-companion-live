import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { PlayerView } from '@/shared/api/types';
import { cn } from '@/shared/ui/cn';

/**
 * Everybody in turn order, as a horizontal strip centred on whoever has the turn. Player characters show their
 * hit points; monsters only a band (the server sends no numbers for them).
 */
export function TurnStrip({ view }: { view: PlayerView }) {
  const { t } = useTranslation();
  const currentRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [view.currentTurnId]);

  return (
    <ol aria-label={t('play.turnOrder')} className="flex gap-2 overflow-x-auto pb-2">
      {view.combatants.map((c) => {
        const isCurrent = c.id === view.currentTurnId;
        const status = c.isDefeated
          ? t('play.defeated')
          : c.kind === 'Monster'
            ? t(`play.band.${c.band ?? 'Unhurt'}`)
            : t('dmCombat.hpOf', { current: c.currentHp ?? 0, max: c.maxHp ?? 0 });
        return (
          <li
            key={c.id}
            ref={isCurrent ? currentRef : undefined}
            aria-current={isCurrent ? 'true' : undefined}
            className={cn(
              'min-w-28 shrink-0 rounded-md border p-2 text-sm',
              isCurrent ? 'border-primary bg-accent' : 'border-border bg-card',
              c.isDefeated && 'opacity-60',
            )}
          >
            <span className="block font-medium">{c.isMine ? `${c.name} ${t('play.you')}` : c.name}</span>
            <span className="block text-xs text-muted-foreground">{c.initiative ?? '–'}</span>
            <span className="block text-xs">{status}</span>
            {c.conditions.length > 0 ? (
              <span className="mt-1 flex flex-wrap gap-1 text-xs text-muted-foreground">
                {c.conditions.map((condition) => (
                  <span key={condition} className="rounded bg-muted px-1">
                    {t(`combat.conditions.${condition}`, { defaultValue: condition })}
                  </span>
                ))}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
