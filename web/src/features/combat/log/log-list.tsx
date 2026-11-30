import { useTranslation } from 'react-i18next';
import type { LogEntry } from '@/shared/api/types';
import { formatLogEntry } from './format-log-entry';

/** The log as sentences, newest first, in a polite live region (so new entries are announced). */
export function LogList({ entries, label }: { entries: readonly LogEntry[]; label: string }) {
  const { t } = useTranslation();
  return (
    <ol aria-live="polite" aria-label={label} className="max-h-[60dvh] space-y-1 overflow-y-auto text-sm">
      {[...entries].reverse().map((entry) => (
        <li key={entry.version}>{formatLogEntry(entry, t)}</li>
      ))}
    </ol>
  );
}
