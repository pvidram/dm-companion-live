import { useTranslation } from 'react-i18next';
import type { LogEntry } from '@/shared/api/types';
import { cn } from '@/shared/ui/cn';
import { formatLogEntry } from './format-log-entry';

/** The log as sentences, newest first, in a polite live region (so new entries are announced). */
export function LogList({
  entries,
  label,
  className,
}: {
  entries: readonly LogEntry[];
  label: string;
  /** Extra classes, merged over the defaults (e.g. another maximum height). */
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <ol
      aria-live="polite"
      aria-label={label}
      className={cn('max-h-[60dvh] space-y-1 overflow-y-auto text-sm', className)}
    >
      {[...entries].reverse().map((entry) => (
        <li key={entry.version}>{formatLogEntry(entry, t)}</li>
      ))}
    </ol>
  );
}
