import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { QueryState } from '@/shared/ui/query-state';
import { ServerError } from '@/shared/ui/server-error';
import { useCreateTable, useTables } from './api';
import { type TableValues, tableSchema } from './schemas';

export function TablesPage() {
  const { t } = useTranslation();
  const tables = useTables();
  return (
    <section className="space-y-6">
      <h1 className="text-3xl text-primary">{t('tables.title')}</h1>
      <CreateTableForm />
      <QueryState query={tables}>
        {(items) =>
          items.length === 0 ? (
            <p className="text-muted-foreground">{t('tables.empty')}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {items.map((table) => (
                <li key={table.id}>
                  <Link
                    to={`/tables/${table.id}`}
                    className="block rounded-md border border-border bg-card p-4 hover:bg-accent"
                  >
                    <span className="block font-display text-lg text-primary [font-variant:small-caps]">
                      {table.name}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {t('tables.characterCount', { count: table.characterCount })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </section>
  );
}

function CreateTableForm() {
  const { t } = useTranslation();
  const create = useCreateTable();
  const form = useForm<TableValues>({ resolver: zodResolver(tableSchema), defaultValues: { name: '' } });
  const error = form.formState.errors.name?.message;
  const submit = form.handleSubmit((values) =>
    create.mutate(values.name, { onSuccess: () => form.reset({ name: '' }) }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-2">
      <div className="min-w-60 flex-1">
        <Field id="new-table-name" label={t('tables.newName')} error={error}>
          <Input
            id="new-table-name"
            aria-invalid={Boolean(error)}
            aria-describedby="new-table-name-error"
            {...form.register('name')}
          />
        </Field>
      </div>
      <Button type="submit" disabled={create.isPending}>
        {t('tables.create')}
      </Button>
      <div className="basis-full">
        <ServerError error={create.error} />
      </div>
    </form>
  );
}
