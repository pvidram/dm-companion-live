import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Input, Textarea } from '@/shared/ui/input';
import { ServerError } from '@/shared/ui/server-error';
import { emptyTemplate, type TemplateValues, templateSchema } from './template-schema';

export interface TemplateFormProps {
  title: string;
  defaultValues?: TemplateValues;
  pending: boolean;
  error: unknown;
  onSubmit: (values: TemplateValues) => void;
  onCancel?: () => void;
}

export function TemplateForm({
  title,
  defaultValues = emptyTemplate,
  pending,
  error,
  onSubmit,
  onCancel,
}: TemplateFormProps) {
  const { t } = useTranslation();
  const id = useId();
  const form = useForm<TemplateValues>({ resolver: zodResolver(templateSchema), defaultValues });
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
      aria-label={title}
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="grid gap-3 rounded-md border border-border bg-card p-4 sm:grid-cols-3"
    >
      <h2 className="text-2xl text-primary sm:col-span-3">{title}</h2>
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
        <Field id={`${id}-notes`} label={t('monsters.templates.notes')} error={errors.notes?.message}>
          <Textarea
            id={`${id}-notes`}
            aria-invalid={Boolean(errors.notes)}
            aria-describedby={`${id}-notes-error`}
            {...form.register('notes')}
          />
        </Field>
      </div>
      <div className="flex gap-2 sm:col-span-3">
        <Button type="submit" disabled={pending}>
          {t('monsters.templates.save')}
        </Button>
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        ) : null}
      </div>
      <div className="sm:col-span-3">
        <ServerError error={error} />
      </div>
    </form>
  );
}
