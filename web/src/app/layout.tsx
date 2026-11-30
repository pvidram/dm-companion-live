import { ScrollText, Skull } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet } from 'react-router';
import { useSession, useSignOut } from '@/features/auth/session';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/ui/cn';
import { LanguageSwitch } from './language-switch';

export function AppLayout() {
  const { t } = useTranslation();
  const session = useSession();
  const signOut = useSignOut();
  const sections = [
    { to: '/tables', label: t('app.tables'), Icon: ScrollText },
    { to: '/monsters', label: t('app.monsters'), Icon: Skull },
  ];

  return (
    <div className="min-h-dvh pb-16 sm:pb-0">
      <header className="border-b-2 border-rule bg-muted">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-2">
          <Link to="/tables" className="font-display text-xl text-primary [font-variant:small-caps]">
            {t('app.name')}
          </Link>
          <nav aria-label={t('app.mainNav')} className="hidden gap-4 sm:flex">
            {sections.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn('border-b-2 border-transparent py-1', isActive && 'border-primary text-primary')
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <LanguageSwitch />
            <span className="hidden text-sm text-muted-foreground sm:inline">
              {session.data?.displayName}
            </span>
            <Button variant="ghost" size="sm" onClick={() => signOut.mutate()} disabled={signOut.isPending}>
              {t('app.signOut')}
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-6xl px-4 py-4 text-xs text-muted-foreground">
        <p>{t('app.srdAttribution')}</p>
      </footer>
      <nav
        aria-label={t('app.mobileNav')}
        className="fixed inset-x-0 bottom-0 flex border-t-2 border-rule bg-muted sm:hidden"
      >
        {sections.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn('flex flex-1 flex-col items-center py-2 text-xs', isActive && 'text-primary')
            }
          >
            <Icon aria-hidden className="size-5" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
