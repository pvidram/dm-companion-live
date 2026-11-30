import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { saveGuest } from '@/features/combat/guest-identity';
import { ApiError } from '@/shared/api/errors';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { ServerError } from '@/shared/ui/server-error';
import { useJoinSession } from './join-api';
import { PlayerShell } from './player-shell';

// The alphabet of the server's join codes: no 0, O, 1 or I.
const joinSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-HJ-NP-Z2-9]{6}$/, { error: 'validation.joinCode' }),
  name: z
    .string()
    .trim()
    .min(1, { error: 'validation.guestName' })
    .max(40, { error: 'validation.guestName' }),
});
type JoinValues = z.infer<typeof joinSchema>;

export function JoinPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const join = useJoinSession();
  const notice = (location.state as { notice?: string } | null)?.notice;
  const form = useForm<JoinValues>({
    resolver: zodResolver(joinSchema),
    defaultValues: { code: (params.get('code') ?? '').toUpperCase(), name: '' },
  });
  const { errors } = form.formState;
  // The join answers 404 without a body for a code that does not exist: say so in the player's words.
  const failure =
    join.error instanceof ApiError && join.error.status === 404
      ? new ApiError(404, 'SessionNotFound')
      : join.error;

  return (
    <PlayerShell>
      <h1 className="text-3xl text-primary">{t('join.title')}</h1>
      <p className="text-muted-foreground">{t('join.hint')}</p>
      {notice === 'expired' ? (
        <p role="status" className="rounded-md border border-border bg-card p-3">
          {t('join.expired')}
        </p>
      ) : null}
      <form
        noValidate
        onSubmit={form.handleSubmit(({ code, name }) =>
          join.mutate(
            { code, name },
            {
              onSuccess: (identity) => {
                saveGuest(code, {
                  sessionId: identity.sessionId,
                  guestId: identity.guestId,
                  name: identity.name,
                  token: identity.guestToken,
                });
                void navigate(`/play/${code}`);
              },
            },
          ),
        )}
        className="space-y-4"
      >
        <Field id="join-code" label={t('join.code')} error={errors.code?.message}>
          <Input
            id="join-code"
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className="h-12 text-center font-mono text-2xl tracking-widest uppercase"
            aria-invalid={Boolean(errors.code)}
            aria-describedby="join-code-error"
            {...form.register('code')}
          />
        </Field>
        <Field id="join-name" label={t('join.name')} error={errors.name?.message}>
          <Input
            id="join-name"
            maxLength={40}
            autoComplete="nickname"
            className="h-12 text-lg"
            aria-invalid={Boolean(errors.name)}
            aria-describedby="join-name-error"
            {...form.register('name')}
          />
        </Field>
        <Button type="submit" className="h-12 w-full text-lg" disabled={join.isPending}>
          {t('join.submit')}
        </Button>
        <ServerError error={failure} />
      </form>
    </PlayerShell>
  );
}
