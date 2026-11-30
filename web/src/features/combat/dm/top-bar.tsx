import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { CombatCommands } from '@/features/combat/hub/use-combat-hub';
import type { ConnectionState } from '@/features/combat/hub/combat-store';
import type { DmView } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/ui/cn';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { JoinCode } from './join-code';

export interface TopBarProps {
  view: DmView;
  connection: ConnectionState;
  pending: boolean;
  commands: CombatCommands;
  /** Extra actions (the "Add monster" button). */
  extra?: ReactNode;
}

export function TopBar({ view, connection, pending, commands, extra }: TopBarProps) {
  const { t } = useTranslation();
  const open = view.status !== 'Ended';
  return (
    <header className="space-y-3 rounded-md border-2 border-rule bg-muted p-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Link to="/tables" className="text-sm text-primary underline">
          {t('dmCombat.backToTables')}
        </Link>
        <p className="text-lg">
          <span className="font-display text-primary">{t(`dmCombat.status.${view.status}`)}</span>
          {view.status === 'Active' ? ` · ${t('dmCombat.round', { round: view.round })}` : null}
        </p>
        <JoinCode code={view.joinCode} />
        <span
          role="status"
          className={cn(
            'rounded-full border px-2 py-0.5 text-xs',
            connection === 'live' ? 'border-border' : 'border-destructive text-destructive',
          )}
        >
          {t(`dmCombat.connection.${connection}`)}
        </span>
      </div>
      {open ? (
        <div className="flex flex-wrap gap-2">
          {extra}
          <Button variant="outline" disabled={pending} onClick={() => void commands.rollMonsterInitiative()}>
            {t('dmCombat.rollInitiative')}
          </Button>
          {view.status === 'Lobby' ? (
            <Button disabled={pending} onClick={() => void commands.start()}>
              {t('dmCombat.start')}
            </Button>
          ) : null}
          {view.status === 'Active' ? (
            <Button disabled={pending} aria-keyshortcuts="N" onClick={() => void commands.nextTurn()}>
              {t('dmCombat.nextTurn')}
            </Button>
          ) : null}
          <ConfirmDialog
            trigger={
              <Button variant="destructive" disabled={pending}>
                {t('dmCombat.end')}
              </Button>
            }
            title={t('dmCombat.confirmEnd')}
            confirmLabel={t('dmCombat.end')}
            onConfirm={() => void commands.end()}
          />
        </div>
      ) : null}
    </header>
  );
}
