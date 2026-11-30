import { useTranslation } from 'react-i18next';
import { LogList } from '@/features/combat/log/log-list';
import type { LogEntry } from '@/shared/api/types';

/** The log the player may see, collapsed by default, newest first. */
export function PlayerLog({ entries }: { entries: readonly LogEntry[] }) {
  const { t } = useTranslation();
  return (
    <details className="rounded-md border border-border bg-card p-3">
      <summary className="cursor-pointer font-medium">{t('play.log')}</summary>
      {entries.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{t('play.logEmpty')}</p>
      ) : null}
      <LogList entries={entries} label={t('play.log')} className="mt-2 max-h-64" />
    </details>
  );
}
