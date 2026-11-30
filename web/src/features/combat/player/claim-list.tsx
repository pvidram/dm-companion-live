import { useTranslation } from 'react-i18next';
import type { CombatCommands } from '@/features/combat/hub/use-combat-hub';
import type { PlayerView } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';

/** The player characters nobody has claimed yet. */
export function ClaimList({
  view,
  commands,
  pending,
}: {
  view: PlayerView;
  commands: CombatCommands;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const free = view.combatants.filter((c) => c.kind === 'Pc' && !c.isClaimed);
  return (
    <section className="space-y-3">
      <h1 className="text-3xl text-primary">{t('play.chooseTitle')}</h1>
      <p className="text-muted-foreground">{t('play.chooseHint')}</p>
      {free.length === 0 ? (
        <p role="status" className="rounded-md border border-border bg-card p-3">
          {t('play.noFree')}
        </p>
      ) : (
        <ul className="space-y-2">
          {free.map((c) => (
            <li key={c.id}>
              <Button
                variant="outline"
                className="h-14 w-full justify-between px-4 text-lg"
                disabled={pending}
                onClick={() => void commands.claim(c.id)}
              >
                <span>{t('play.claim', { name: c.name })}</span>
                <span className="text-sm text-muted-foreground">
                  {t('dmCombat.hpOf', { current: c.currentHp ?? 0, max: c.maxHp ?? 0 })}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
