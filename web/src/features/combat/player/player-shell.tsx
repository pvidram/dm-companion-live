import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '@/app/language-switch';

/** The frame of the player screens: the app name and the language switch, nothing of the DM's navigation. */
export function PlayerShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="min-h-dvh">
      <header className="border-b-2 border-rule bg-muted">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-2">
          <span className="font-display text-xl text-primary [font-variant:small-caps]">{t('app.name')}</span>
          <LanguageSwitch />
        </div>
      </header>
      <main className="mx-auto max-w-md space-y-4 px-4 py-4">{children}</main>
    </div>
  );
}
