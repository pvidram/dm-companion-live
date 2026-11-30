import { useTranslation } from 'react-i18next';
import { LogList } from '@/features/combat/log/log-list';
import type { LogEntry } from '@/shared/api/types';

/** The DM's log panel: a heading, the empty message, and the shared list. */
export function CombatLog({ entries }: { entries: readonly LogEntry[] }) {
  const { t } = useTranslation();
  return (
    <section className="space-y-2 rounded-md border border-border bg-card p-3">
      <h2 className="text-xl text-primary">{t('dmCombat.log')}</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('dmCombat.logEmpty')}</p>
      ) : null}
      <LogList entries={entries} label={t('dmCombat.log')} />
    </section>
  );
}
