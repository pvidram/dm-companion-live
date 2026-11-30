import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router';
import { LanguageSwitch } from '@/app/language-switch';
import { Button } from '@/shared/ui/button';
import { ServerError } from '@/shared/ui/server-error';
import { useDevSignIn, useAuthProviders, useSession } from './session';

export function LandingPage() {
  const { t } = useTranslation();
  const providers = useAuthProviders();
  const session = useSession({ enabled: providers.isSuccess });
  const devSignIn = useDevSignIn();
  const notice = (useLocation().state as { notice?: string } | null)?.notice;

  if (session.data) {
    return <Navigate to="/tables" replace />;
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-4 text-center">
      <div className="self-end">
        <LanguageSwitch />
      </div>
      <h1 className="text-5xl text-primary">{t('app.name')}</h1>
      <p className="text-muted-foreground">{t('landing.tagline')}</p>
      {notice === 'expired' ? (
        <p role="status" className="rounded-md border border-border bg-card p-3">
          {t('landing.expired')}
        </p>
      ) : null}
      <hr className="w-full border-t-2 border-rule" />
      {providers.isSuccess ? (
        <div className="flex flex-col items-center gap-3">
          {providers.data.google ? (
            <Button asChild>
              <a href="/api/auth/google/login?returnUrl=%2Ftables">{t('landing.google')}</a>
            </Button>
          ) : null}
          {providers.data.dev ? (
            <Button variant="outline" onClick={() => devSignIn.mutate()} disabled={devSignIn.isPending}>
              {t('landing.dev')}
            </Button>
          ) : null}
          {!providers.data.google && !providers.data.dev ? (
            <p className="text-muted-foreground">{t('landing.noSignIn')}</p>
          ) : null}
          <ServerError error={devSignIn.error} />
        </div>
      ) : providers.isError ? (
        <div className="flex flex-col items-center gap-3">
          <p role="alert" className="text-destructive">
            {t('landing.serverDown')}
          </p>
          <Button variant="outline" onClick={() => void providers.refetch()}>
            {t('landing.retry')}
          </Button>
        </div>
      ) : (
        <p role="status" className="italic text-muted-foreground">
          {t('landing.waking')}
        </p>
      )}
    </main>
  );
}
