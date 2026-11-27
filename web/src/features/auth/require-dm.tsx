import { useTranslation } from 'react-i18next';
import { Navigate, Outlet } from 'react-router';
import { useSession } from './session';

/** Renders the DM routes only for a signed-in DM; anyone else goes to the landing page. */
export function RequireDm() {
  const { t } = useTranslation();
  const session = useSession();
  if (session.isPending) {
    return (
      <p role="status" className="p-6 text-muted-foreground">
        {t('common.loading')}
      </p>
    );
  }

  return session.data ? <Outlet /> : <Navigate to="/" replace />;
}
