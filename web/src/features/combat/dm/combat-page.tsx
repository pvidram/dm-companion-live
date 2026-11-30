import * as Dialog from '@radix-ui/react-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { useCombatHub } from '@/features/combat/hub/use-combat-hub';
import { useIsWide } from '@/features/combat/use-is-wide';
import { tablesKey } from '@/features/tables/api';
import { errorMessageKey } from '@/shared/api/errors';
import { Button } from '@/shared/ui/button';
import { AddMonsterDialog } from './add-monster-dialog';
import { CombatLog } from './combat-log';
import { CombatantPanel } from './combatant-panel';
import { InitiativeList } from './initiative-list';
import { TopBar } from './top-bar';
import { useCombatShortcuts } from './use-combat-shortcuts';

/** `/combat/:code`: a new code is a new combat, so the screen (and its connection) is keyed by it. */
export function CombatPage() {
  const { code = '' } = useParams();
  return <CombatScreen key={code} code={code} />;
}

function CombatScreen({ code }: { code: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { state, commands, pending, retry } = useCombatHub({ code });
  const wide = useIsWide();
  // Nothing goes out while a command is in flight, nor before the join answered (it would be `NotJoined`).
  const busy = pending || state.connection !== 'live';
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const dm = state.view?.role === 'dm' ? state.view.dm : null;

  // The table page decides between "Start combat" and "Back to combat" from what it cached: mark it stale on leaving.
  useEffect(
    () => () => {
      void queryClient.invalidateQueries({ queryKey: tablesKey, refetchType: 'none' });
    },
    [queryClient],
  );

  useCombatShortcuts({
    canAdvance: dm?.status === 'Active',
    pending: busy,
    onNextTurn: commands.nextTurn,
  });

  if (!dm) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        {state.error ? (
          <div role="alert" className="space-y-3">
            <p className="text-destructive">{t(errorMessageKey(state.error))}</p>
            <div className="flex gap-2">
              {state.error === 'HubError' ? <Button onClick={retry}>{t('dmCombat.retry')}</Button> : null}
              <Button asChild variant="outline">
                <Link to="/tables">{t('dmCombat.backToTables')}</Link>
              </Button>
            </div>
          </div>
        ) : (
          <p role="status" className="text-muted-foreground">
            {t('dmCombat.connecting')}
          </p>
        )}
      </main>
    );
  }

  const selected = dm.combatants.find((combatant) => combatant.id === selectedId) ?? null;
  const current = dm.combatants.find((combatant) => combatant.id === dm.currentTurnId) ?? null;
  const panel = selected ? (
    <CombatantPanel key={selected.id} combatant={selected} commands={commands} pending={busy} />
  ) : (
    <p className="rounded-md border border-border bg-card p-4 text-muted-foreground">
      {t('dmCombat.selectCombatant')}
    </p>
  );

  return (
    <main className="mx-auto max-w-7xl space-y-4 p-4">
      {state.error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-md border border-destructive p-3"
        >
          <p className="text-destructive">{t(errorMessageKey(state.error))}</p>
          <Button variant="outline" onClick={retry}>
            {t('dmCombat.retry')}
          </Button>
        </div>
      ) : null}
      <TopBar
        view={dm}
        connection={state.connection}
        pending={busy}
        commands={commands}
        extra={<AddMonsterDialog onAdd={commands.addMonster} pending={busy} />}
      />
      {dm.status === 'Ended' ? (
        <p className="rounded-md border border-border bg-card p-3">{t('dmCombat.ended')}</p>
      ) : null}
      <p aria-live="polite" className="sr-only">
        {dm.status === 'Active' && current
          ? t('dmCombat.turnAnnouncement', { round: dm.round, name: current.name })
          : ''}
      </p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <InitiativeList view={dm} selectedId={selectedId} onSelect={setSelectedId} />
        {wide ? <div>{panel}</div> : null}
        <CombatLog entries={state.log} />
      </div>
      {wide ? null : (
        <Dialog.Root
          open={selected !== null}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedId(null);
            }
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 bg-black/40" />
            <Dialog.Content className="fixed inset-x-0 bottom-0 max-h-[85dvh] space-y-3 overflow-y-auto rounded-t-lg border-t border-border bg-background p-4 shadow-lg">
              <Dialog.Title className="sr-only">{selected?.name ?? ''}</Dialog.Title>
              <Dialog.Description className="sr-only">{t('dmCombat.panelDescription')}</Dialog.Description>
              {panel}
              <Dialog.Close asChild>
                <Button variant="outline">{t('dmCombat.closePanel')}</Button>
              </Dialog.Close>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </main>
  );
}
