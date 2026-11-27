import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from './label';

export interface FieldProps {
  id: string;
  label: string;
  /** An i18n key (validation messages are keys). */
  error?: string;
  hint?: string;
  children: ReactNode;
}

/** Label + control + hint + translated error. Controls use `aria-describedby={`${id}-error`}`. */
export function Field({ id, label, error, hint, children }: FieldProps) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      ) : null}
    </div>
  );
}
