import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConditionPicker } from '@/features/combat/condition-picker';
import { parseAmount, parseInitiative, withAmount } from '@/features/combat/amounts';
import type { CombatCommands, CommandOutcome } from '@/features/combat/hub/use-combat-hub';
import type { PlayerCombatant, PlayerView } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';

// −1, −5, +1, +5: damage first, then healing.
const QUICK = [
  { n: 1, heal: false },
  { n: 5, heal: false },
  { n: 1, heal: true },
  { n: 5, heal: true },
] as const;

export interface CharacterCardProps {
  me: PlayerCombatant;
  status: PlayerView['status'];
  commands: CombatCommands;
  pending: boolean;
}

/** The player's own character: large hit points, quick buttons, an amount, temporary HP, conditions, initiative. */
export function CharacterCard({ me, status, commands, pending }: CharacterCardProps) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState('');
  const [temp, setTemp] = useState('');
  // The initiative field follows the server: `draft` is what the player typed, `null` while they have not.
  const [initiativeDraft, setInitiativeDraft] = useState<string | null>(null);
  const initiative = initiativeDraft ?? (me.initiative == null ? '' : String(me.initiative));
  const amountValue = parseAmount(amount);
  const tempValue = parseAmount(temp);
  const initiativeValue = parseInitiative(initiative);
  const inLobby = status === 'Lobby';
  // Once the combat starts the field is locked: show the server value, not a draft that was never sent.
  if (!inLobby && initiativeDraft !== null) {
    setInitiativeDraft(null);
  }

  const sendAmount = async (
    action: (id: string, amount: number) => Promise<CommandOutcome>,
    value: number | null,
    clear: () => void,
  ) => {
    if ((await withAmount(value, me.id, action))?.ok) {
      clear();
    }
  };

  return (
    <section className="space-y-4 rounded-md border border-border bg-card p-4">
      <header className="text-center">
        <h2 className="text-2xl text-primary">{me.name}</h2>
        <p className="font-display text-6xl text-primary">
          <span className="sr-only">{t('monsters.hp')} </span>
          {`${me.currentHp ?? 0} / ${me.maxHp ?? 0}`}
        </p>
        {me.tempHp ? (
          <p className="text-sm text-muted-foreground">{t('play.tempHp', { temp: me.tempHp })}</p>
        ) : null}
      </header>

      <div className="grid grid-cols-4 gap-2">
        {QUICK.map(({ n, heal }) => (
          <Button
            key={`${heal ? 'heal' : 'damage'}${n}`}
            variant={heal ? 'outline' : 'destructive'}
            className="h-14 text-xl"
            disabled={pending}
            aria-label={t(heal ? 'play.healN' : 'play.damageN', { n })}
            onClick={() => void (heal ? commands.heal(me.id, n) : commands.applyDamage(me.id, n))}
          >
            {heal ? `+${n}` : `−${n}`}
          </Button>
        ))}
      </div>

      <div className="space-y-2">
        <Field id="play-amount" label={t('play.amount')}>
          <Input
            id="play-amount"
            type="number"
            inputMode="numeric"
            min={0}
            className="h-12 text-lg"
            disabled={pending}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="destructive"
            className="h-12"
            disabled={pending || amountValue === null}
            onClick={() => void sendAmount(commands.applyDamage, amountValue, () => setAmount(''))}
          >
            {t('play.damage')}
          </Button>
          <Button
            variant="outline"
            className="h-12"
            disabled={pending || amountValue === null}
            onClick={() => void sendAmount(commands.heal, amountValue, () => setAmount(''))}
          >
            {t('play.heal')}
          </Button>
        </div>
      </div>

      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field id="play-temp" label={t('play.tempHpField')}>
            <Input
              id="play-temp"
              type="number"
              inputMode="numeric"
              min={0}
              className="h-12 text-lg"
              disabled={pending}
              value={temp}
              onChange={(event) => setTemp(event.target.value)}
            />
          </Field>
        </div>
        <Button
          variant="outline"
          className="h-12"
          disabled={pending || tempValue === null}
          onClick={() => void sendAmount(commands.setTempHp, tempValue, () => setTemp(''))}
        >
          {t('play.setTempHp')}
        </Button>
      </div>

      <ConditionPicker
        selected={me.conditions}
        disabled={pending}
        onChange={(conditions) => void commands.setConditions(me.id, conditions)}
      />

      <div className="space-y-1">
        <div className="flex items-end gap-2">
          <div className="w-32">
            <Field id="play-initiative" label={t('play.initiative')}>
              <Input
                id="play-initiative"
                type="number"
                inputMode="numeric"
                className="h-12 text-lg"
                disabled={pending || !inLobby}
                value={initiative}
                onChange={(event) => setInitiativeDraft(event.target.value)}
              />
            </Field>
          </div>
          <Button
            variant="outline"
            className="h-12"
            disabled={pending || !inLobby || initiativeValue === null}
            onClick={() => {
              void sendAmount(commands.setInitiative, initiativeValue, () => setInitiativeDraft(null));
            }}
          >
            {t('play.setInitiative')}
          </Button>
        </div>
        {inLobby ? null : <p className="text-xs text-muted-foreground">{t('play.initiativeLocked')}</p>}
      </div>
    </section>
  );
}
