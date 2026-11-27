import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { ServerError } from '@/shared/ui/server-error';
import { type CharacterValues, characterSchema } from './schemas';

export interface CharacterFormProps {
  title: string;
  submitLabel: string;
  defaultValues?: CharacterValues;
  pending: boolean;
  error: unknown;
  onSubmit: (values: CharacterValues, reset: () => void) => void;
  onCancel?: () => void;
}

const empty: CharacterValues = { name: '', maxHp: 10, ac: 10, dexModifier: 0 };

export function CharacterForm({
  title,
  submitLabel,
  defaultValues = empty,
  pending,
  error,
  onSubmit,
  onCancel,
}: CharacterFormProps) {
  const { t } = useTranslation();
  const id = useId();
  const form = useForm<CharacterValues>({ resolver: zodResolver(characterSchema), defaultValues });
  const { errors } = form.formState;
  const submit = form.handleSubmit((values) => onSubmit(values, () => form.reset(empty)));

  const number = (name: 'maxHp' | 'ac' | 'dexModifier', label: string) => (
    <Field id={`${id}-${name}`} label={label} error={errors[name]?.message}>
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
      aria-label={title}
      onSubmit={submit}
      noValidate
      className="grid gap-3 rounded-md border border-border bg-card p-4 sm:grid-cols-4"
    >
      <div className="sm:col-span-4">
        <Field id={`${id}-name`} label={t('tables.character.name')} error={errors.name?.message}>
          <Input
            id={`${id}-name`}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={`${id}-name-error`}
            {...form.register('name')}
          />
        </Field>
      </div>
      {number('maxHp', t('tables.character.maxHp'))}
      {number('ac', t('tables.character.ac'))}
      {number('dexModifier', t('tables.character.dexModifier'))}
      <div className="flex items-end gap-2">
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        ) : null}
      </div>
      <div className="sm:col-span-4">
        <ServerError error={error} />
      </div>
    </form>
  );
}
