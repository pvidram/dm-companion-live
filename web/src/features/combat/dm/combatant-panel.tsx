import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parseAmount, parseInitiative, withAmount } from '@/features/combat/amounts';
import { ConditionPicker } from '@/features/combat/condition-picker';
import type { CombatCommands } from '@/features/combat/hub/use-combat-hub';
import { useSrdMonster } from '@/features/monsters/api';
import { useTemplate } from '@/features/monsters/templates-api';
import type { DmCombatant } from '@/shared/api/types';
import { useLanguage } from '@/shared/i18n/use-language';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { StatBlock } from '@/shared/ui/stat-block';
import { AMOUNT_INPUT_ID } from './use-combat-shortcuts';

export interface CombatantPanelProps {
  combatant: DmCombatant;
  commands: CombatCommands;
  /** True while a command is in flight or the connection is not live: every control is disabled. */
  pending: boolean;
}

/** Everything the DM can do to the selected combatant. Mount it with `key={combatant.id}` so its fields reset. */
export function CombatantPanel({ combatant, commands, pending }: CombatantPanelProps) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState('');
  // `null` = the DM has not typed: the field shows what the server says, so a broadcast updates it.
  const [initiativeDraft, setInitiativeDraft] = useState<string | null>(null);
  const initiative = initiativeDraft ?? (combatant.initiative == null ? '' : String(combatant.initiative));
  const [newName, setNewName] = useState('');
  const amountValue = parseAmount(amount);
  const initiativeValue = parseInitiative(initiative);
  const isMonster = combatant.kind === 'Monster';

  const runAmount = async (action: Parameters<typeof withAmount>[2]) => {
    const outcome = await withAmount(amountValue, combatant.id, action);
    if (outcome?.ok) {
      setAmount('');
    }
  };

  const setInitiativeValue = async (value: number) => {
    const outcome = await commands.setInitiative(combatant.id, value);
    if (outcome.ok) {
      setInitiativeDraft(null);
    }
  };

  const rename = async () => {
    const outcome = await commands.renameCombatant(combatant.id, newName.trim());
    if (outcome.ok) {
      setNewName('');
    }
  };

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-md border border-border bg-card p-4">
        <header>
          <h2 className="text-2xl text-primary">{combatant.name}</h2>
          <p className="text-sm text-muted-foreground">
            {`${t('monsters.ac')} ${combatant.ac} · ${t('dmCombat.hpOf', { current: combatant.currentHp, max: combatant.maxHp })}`}
          </p>
        </header>

        <div className="space-y-2">
          <Field id={AMOUNT_INPUT_ID} label={t('dmCombat.amount')}>
            <Input
              id={AMOUNT_INPUT_ID}
              type="number"
              inputMode="numeric"
              min={0}
              disabled={pending}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              disabled={pending || amountValue === null}
              onClick={() => void runAmount(commands.applyDamage)}
            >
              {t('dmCombat.damage')}
            </Button>
            <Button
              variant="outline"
              disabled={pending || amountValue === null}
              onClick={() => void runAmount(commands.heal)}
            >
              {t('dmCombat.heal')}
            </Button>
            <Button
              variant="outline"
              disabled={pending || amountValue === null}
              onClick={() => void runAmount(commands.setTempHp)}
            >
              {t('dmCombat.tempHpAction')}
            </Button>
          </div>
        </div>

        <div className="flex items-end gap-2">
          <div className="w-32">
            <Field id="combatant-initiative" label={t('dmCombat.initiative')}>
              <Input
                id="combatant-initiative"
                type="number"
                inputMode="numeric"
                disabled={pending}
                value={initiative}
                onChange={(event) => setInitiativeDraft(event.target.value)}
              />
            </Field>
          </div>
          <Button
            variant="outline"
            disabled={pending || initiativeValue === null}
            onClick={() => {
              if (initiativeValue !== null) {
                void setInitiativeValue(initiativeValue);
              }
            }}
          >
            {t('dmCombat.setInitiative')}
          </Button>
        </div>

        <ConditionPicker
          selected={combatant.conditions}
          disabled={pending}
          onChange={(conditions) => void commands.setConditions(combatant.id, conditions)}
        />

        <div className="flex flex-wrap gap-2">
          {combatant.isHidden ? (
            <Button variant="outline" disabled={pending} onClick={() => void commands.reveal(combatant.id)}>
              {t('dmCombat.reveal')}
            </Button>
          ) : null}
          {combatant.kind === 'Pc' && combatant.claimedBy != null ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => void commands.releaseClaim(combatant.id)}
            >
              {t('dmCombat.releaseClaim')}
            </Button>
          ) : null}
          <ConfirmDialog
            trigger={
              <Button variant="outline" disabled={pending}>
                {t('dmCombat.remove')}
              </Button>
            }
            title={t('dmCombat.confirmRemove', { name: combatant.name })}
            confirmLabel={t('dmCombat.remove')}
            onConfirm={() => void commands.remove(combatant.id)}
          />
        </div>

        {isMonster ? (
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (newName.trim() !== '') {
                void rename();
              }
            }}
          >
            <div className="min-w-0 flex-1">
              <Field id="combatant-new-name" label={t('dmCombat.newName')}>
                <Input
                  id="combatant-new-name"
                  maxLength={80}
                  disabled={pending}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                />
              </Field>
            </div>
            <Button type="submit" variant="outline" disabled={pending || newName.trim() === ''}>
              {t('dmCombat.rename')}
            </Button>
          </form>
        ) : null}
      </section>

      {combatant.sourceKind === 'Srd' && combatant.sourceId ? (
        <SrdStatBlock slug={combatant.sourceId} />
      ) : null}
      {combatant.sourceKind === 'Template' && combatant.sourceId ? (
        <TemplateStatBlock id={combatant.sourceId} />
      ) : null}
    </div>
  );
}

// The stat block is a help, not part of the combat: while it loads, or when the template was deleted, show nothing.

function SrdStatBlock({ slug }: { slug: string }) {
  const lang = useLanguage();
  const monster = useSrdMonster(slug, lang).data;
  return monster ? (
    <StatBlock
      name={monster.name}
      subtitle={monster.statBlock.subtitle}
      ac={monster.ac}
      hpAverage={monster.hpAverage}
      hpFormula={monster.hpFormula}
      initiativeBonus={monster.initiativeBonus}
      abilities={monster.abilities}
      details={monster.statBlock.details}
      sections={monster.statBlock.sections}
    />
  ) : null;
}

function TemplateStatBlock({ id }: { id: string }) {
  const { t } = useTranslation();
  const template = useTemplate(id).data;
  return template ? (
    <StatBlock
      name={template.name}
      subtitle={t('monsters.templateSubtitle')}
      ac={template.ac}
      hpAverage={template.maxHp}
      hpFormula={template.hpFormula}
      initiativeBonus={template.initiativeBonus}
      notes={template.notes}
    />
  ) : null;
}
