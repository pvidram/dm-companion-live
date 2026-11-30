import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router';
import { clearGuest, type GuestIdentity, readGuest } from '@/features/combat/guest-identity';
import { useCombatHub } from '@/features/combat/hub/use-combat-hub';
import { errorMessageKey } from '@/shared/api/errors';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/ui/cn';
import { CharacterCard } from './character-card';
import { ClaimList } from './claim-list';
import { PlayerLog } from './player-log';
import { PlayerShell } from './player-shell';
import { TurnStrip } from './turn-strip';

/** `/play/:code`: a new code is a new combat, so the screen (and its connection) is keyed by it. */
export function PlayPage() {
  const { code = '' } = useParams();
  return <PlayGate key={code} code={code.toUpperCase()} />;
}

/** Without a stored identity there is nothing to connect with: back to the join form. */
function PlayGate({ code }: { code: string }) {
  const [guest] = useState(() => readGuest(code));
  if (!guest) {
    return <Navigate to={`/join?code=${encodeURIComponent(code)}`} replace />;
  }

  return (
    <PlayerShell>
      <PlayScreen code={code} guest={guest} />
    </PlayerShell>
  );
}

function PlayScreen({ code, guest }: { code: string; guest: GuestIdentity }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { state, commands, pending, retry } = useCombatHub({ code, guestToken: guest.token });
  const busy = pending || state.connection !== 'live';
  const view = state.view?.role === 'player' ? state.view.player : null;

  if (!view) {
    return state.error ? (
      <div role="alert" className="space-y-3">
        <p className="text-destructive">{t(errorMessageKey(state.error))}</p>
        <Button onClick={retry}>{t('play.retry')}</Button>
      </div>
    ) : (
      <p role="status" className="text-muted-foreground">
        {t('play.connecting')}
      </p>
    );
  }

  if (view.status === 'Ended') {
    return (
      <section className="space-y-3 text-center">
        <h1 className="text-3xl text-primary">{t('play.ended')}</h1>
        <p className="text-muted-foreground">{t('play.endedHint')}</p>
        <Button
          variant="outline"
          onClick={() => {
            clearGuest(code);
            void navigate('/join', { replace: true });
          }}
        >
          {t('play.leave')}
        </Button>
      </section>
    );
  }

  const me = view.combatants.find((c) => c.isMine) ?? null;
  const current = view.combatants.find((c) => c.id === view.currentTurnId) ?? null;
  const myTurn = view.status === 'Active' && me !== null && view.currentTurnId === me.id;

  return (
    <div className="space-y-4">
      {state.connection === 'live' ? null : (
        <p role="status" className="rounded-md border border-destructive p-2 text-sm text-destructive">
          {t(`play.${state.connection === 'closed' ? 'disconnected' : state.connection}`)}
        </p>
      )}
      {me === null ? (
        <ClaimList view={view} commands={commands} pending={busy} />
      ) : (
        <>
          <div
            role="status"
            aria-live="polite"
            className={cn(
              myTurn && 'rounded-md bg-primary p-3 text-center font-display text-3xl text-primary-foreground',
            )}
          >
            {myTurn ? t('play.yourTurn') : ''}
          </div>
          <p aria-live="polite" className="sr-only">
            {view.status === 'Active' && current && !myTurn
              ? t('play.turnOf', { round: view.round, name: current.name })
              : ''}
          </p>
          <TurnStrip view={view} />
          <CharacterCard me={me} status={view.status} commands={commands} pending={busy} />
          <PlayerLog entries={state.log} />
        </>
      )}
    </div>
  );
}
