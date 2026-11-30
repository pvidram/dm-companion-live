import { zodResolver } from '@hookform/resolvers/zod';
import * as Dialog from '@radix-ui/react-dialog';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { CommandOutcome } from '@/features/combat/hub/use-combat-hub';
import { PAGE_SIZE, useSrdSearch } from '@/features/monsters/api';
import { useMonsterLine } from '@/features/monsters/labels';
import { type TemplateValues, templateSchema } from '@/features/monsters/template-schema';
import { useTemplates } from '@/features/monsters/templates-api';
import { optionalText } from '@/shared/forms/rules';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { useLanguage } from '@/shared/i18n/use-language';
import type { AddMonsterInput, MonsterSourceInput } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/ui/cn';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { QueryState } from '@/shared/ui/query-state';

const SEARCH_DELAY_MS = 250;
const MAX_COUNT = 20;

type Tab = 'srd' | 'templates' | 'adhoc';
const TABS: readonly Tab[] = ['srd', 'templates', 'adhoc'];

// An ad hoc monster is a template without notes.
const adHocSchema = templateSchema.omit({ notes: true });
type AdHocValues = Omit<TemplateValues, 'notes'>;
const adHocDefaults: AdHocValues = { name: '', maxHp: 10, ac: 10, initiativeBonus: 0, hpFormula: '' };

interface TabProps {
  onPick: (source: MonsterSourceInput, label: string) => void;
  disabled: boolean;
  /** A command is in flight or the connection is not live: free-text inputs lock too. */
  pending: boolean;
}

export interface AddMonsterDialogProps {
  onAdd: (input: AddMonsterInput) => Promise<CommandOutcome>;
  pending: boolean;
}

/**
 * Adds monsters to the combat from the SRD, a template or ad hoc stats. It stays open after an add (the DM
 * usually adds several kinds) and says what was added; a rejection is toasted by the hub hook.
 */
export function AddMonsterDialog({ onAdd, pending }: AddMonsterDialogProps) {
  const { t } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('srd');
  const [count, setCount] = useState('1');
  const [rollHp, setRollHp] = useState(false);
  const [isHidden, setIsHidden] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const countValue = /^\d{1,2}$/.test(count.trim()) ? Number(count) : 0;
  const countValid = countValue >= 1 && countValue <= MAX_COUNT;

  const add = async (source: MonsterSourceInput, label: string) => {
    if (!countValid) {
      return;
    }

    const outcome = await onAdd({ source, count: countValue, rollHp, isHidden });
    if (outcome.ok) {
      setAdded(label);
    }
  };

  const tabProps: TabProps = {
    onPick: (source, label) => void add(source, label),
    disabled: pending || !countValid,
    pending,
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button>{t('addMonster.open')}</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 flex max-h-[90dvh] w-[min(94vw,44rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-md border border-border bg-card p-5 shadow-lg">
          <Dialog.Title className="text-2xl text-primary">{t('addMonster.title')}</Dialog.Title>
          <Dialog.Description className="sr-only">{t('addMonster.description')}</Dialog.Description>

          <div className="grid items-start gap-3 sm:grid-cols-3">
            <Field
              id={`${id}-count`}
              label={t('addMonster.count')}
              error={countValid ? undefined : 'addMonster.countInvalid'}
            >
              <Input
                id={`${id}-count`}
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_COUNT}
                disabled={pending}
                aria-invalid={!countValid}
                aria-describedby={`${id}-count-error`}
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            </Field>
            <fieldset className="space-y-1">
              <legend className="text-sm font-medium">{t('addMonster.hp')}</legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  disabled={pending}
                  name={`${id}-hp`}
                  checked={!rollHp}
                  onChange={() => setRollHp(false)}
                />
                {t('addMonster.hpAverage')}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  disabled={pending}
                  name={`${id}-hp`}
                  checked={rollHp}
                  onChange={() => setRollHp(true)}
                />
                {t('addMonster.hpRolled')}
              </label>
            </fieldset>
            <label className="flex items-center gap-2 pt-6 text-sm">
              <input
                type="checkbox"
                disabled={pending}
                checked={isHidden}
                onChange={(event) => setIsHidden(event.target.checked)}
              />
              {t('addMonster.hidden')}
            </label>
          </div>

          <div
            role="tablist"
            aria-label={t('addMonster.title')}
            className="flex gap-4 border-b border-border"
          >
            {TABS.map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                id={`${id}-${name}-tab`}
                aria-selected={tab === name}
                aria-controls={`${id}-panel`}
                onClick={() => setTab(name)}
                className={cn(
                  'border-b-2 border-transparent px-1 pb-2',
                  tab === name && 'border-primary font-medium text-primary',
                )}
              >
                {t(`addMonster.tabs.${name}`)}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}-tab`}>
            {tab === 'srd' ? <SrdTab {...tabProps} /> : null}
            {tab === 'templates' ? <TemplatesTab {...tabProps} /> : null}
            {tab === 'adhoc' ? <AdHocTab {...tabProps} /> : null}
          </div>

          <p role="status" className="min-h-5 text-sm text-primary">
            {added === null ? '' : t('addMonster.added', { name: added })}
          </p>
          <p className="rounded-md border border-border bg-muted p-2 text-sm">
            {t('addMonster.templateNote')}
          </p>
          <Dialog.Close asChild>
            <Button variant="outline" className="self-end">
              {t('addMonster.close')}
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SrdTab({ onPick, disabled }: TabProps) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const line = useMonsterLine();
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(text, SEARCH_DELAY_MS).trim();
  const search = useSrdSearch(q, lang, page);

  return (
    <div className="space-y-3">
      <Input
        type="search"
        aria-label={t('monsters.search')}
        placeholder={t('monsters.search')}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setPage(1);
        }}
      />
      <QueryState query={search}>
        {(result) => {
          const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
          return result.items.length === 0 ? (
            <p className="text-muted-foreground">{t('monsters.noResults')}</p>
          ) : (
            <>
              <ul className="divide-y divide-border rounded-md border border-border">
                {result.items.map((monster) => (
                  <li key={monster.slug} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span>
                      <span className="block font-medium text-primary">{monster.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {`${line(monster)} · ${t('monsters.ac')} ${monster.ac} · ${t('monsters.hp')} ${monster.hpAverage}`}
                      </span>
                    </span>
                    <Button
                      size="sm"
                      disabled={disabled}
                      aria-label={t('addMonster.addNamed', { name: monster.name })}
                      onClick={() => onPick({ srdSlug: monster.slug }, monster.name)}
                    >
                      {t('addMonster.add')}
                    </Button>
                  </li>
                ))}
              </ul>
              {pages > 1 ? (
                <div className="flex items-center justify-between text-sm">
                  <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                    {t('monsters.previous')}
                  </Button>
                  <span>{t('monsters.page', { page: result.page, pages })}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={page >= pages}
                    onClick={() => setPage(page + 1)}
                  >
                    {t('monsters.next')}
                  </Button>
                </div>
              ) : null}
            </>
          );
        }}
      </QueryState>
    </div>
  );
}

function TemplatesTab({ onPick, disabled }: TabProps) {
  const { t } = useTranslation();
  const templates = useTemplates();
  return (
    <QueryState query={templates}>
      {(items) =>
        items.length === 0 ? (
          <p className="text-muted-foreground">{t('monsters.templates.empty')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {items.map((template) => (
              <li key={template.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span>
                  <span className="block font-medium text-primary">{template.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {`${t('monsters.ac')} ${template.ac} · ${t('monsters.hp')} ${template.maxHp}`}
                  </span>
                </span>
                <Button
                  size="sm"
                  disabled={disabled}
                  aria-label={t('addMonster.addNamed', { name: template.name })}
                  onClick={() => onPick({ templateId: template.id }, template.name)}
                >
                  {t('addMonster.add')}
                </Button>
              </li>
            ))}
          </ul>
        )
      }
    </QueryState>
  );
}

function AdHocTab({ onPick, disabled, pending }: TabProps) {
  const { t } = useTranslation();
  const id = useId();
  const form = useForm<AdHocValues>({ resolver: zodResolver(adHocSchema), defaultValues: adHocDefaults });
  const { errors } = form.formState;

  const number = (name: 'maxHp' | 'ac' | 'initiativeBonus') => (
    <Field id={`${id}-${name}`} label={t(`monsters.templates.${name}`)} error={errors[name]?.message}>
      <Input
        id={`${id}-${name}`}
        type="number"
        inputMode="numeric"
        aria-invalid={Boolean(errors[name])}
        aria-describedby={`${id}-${name}-error`}
        {...form.register(name, { valueAsNumber: true })}
      />
    </Field>
  );

  return (
    <form
      aria-label={t('addMonster.tabs.adhoc')}
      noValidate
      onSubmit={form.handleSubmit((values) =>
        onPick(
          {
            custom: {
              name: values.name,
              maxHp: values.maxHp,
              ac: values.ac,
              initiativeBonus: values.initiativeBonus,
              hpFormula: optionalText(values.hpFormula),
            },
          },
          values.name,
        ),
      )}
      className="grid gap-3 sm:grid-cols-3"
    >
      <fieldset disabled={pending} className="contents">
        <div className="sm:col-span-3">
          <Field id={`${id}-name`} label={t('monsters.templates.name')} error={errors.name?.message}>
            <Input
              id={`${id}-name`}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={`${id}-name-error`}
              {...form.register('name')}
            />
          </Field>
        </div>
        {number('maxHp')}
        {number('ac')}
        {number('initiativeBonus')}
        <div className="sm:col-span-3">
          <Field
            id={`${id}-hpFormula`}
            label={t('monsters.templates.hpFormula')}
            hint={t('monsters.templates.hpFormulaHint')}
            error={errors.hpFormula?.message}
          >
            <Input
              id={`${id}-hpFormula`}
              aria-invalid={Boolean(errors.hpFormula)}
              aria-describedby={`${id}-hpFormula-error`}
              {...form.register('hpFormula')}
            />
          </Field>
        </div>
        <div className="sm:col-span-3">
          <Button type="submit" disabled={disabled}>
            {t('addMonster.add')}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
