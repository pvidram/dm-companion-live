import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { useStartCombat } from '@/features/combat/api';
import type { Character, TableDetail } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Field } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { QueryState } from '@/shared/ui/query-state';
import { ServerError } from '@/shared/ui/server-error';
import { formatBonus } from '@/shared/ui/stat-block-format';
import {
  tableKey,
  useAddCharacter,
  useDeleteTable,
  useRemoveCharacter,
  useRenameTable,
  useTable,
  useUpdateCharacter,
} from './api';
import { CharacterForm } from './character-form';
import { type TableValues, tableSchema } from './schemas';

export function TableDetailPage() {
  const { id = '' } = useParams();
  const table = useTable(id);
  return <QueryState query={table}>{(data) => <TableDetailView table={data} />}</QueryState>;
}

function TableDetailView({ table }: { table: TableDetail }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useDeleteTable();
  const add = useAddCharacter(table.id);

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl text-primary">{table.name}</h1>
        <ConfirmDialog
          trigger={<Button variant="outline">{t('tables.delete')}</Button>}
          title={t('tables.confirmDelete')}
          confirmLabel={t('common.delete')}
          onConfirm={() =>
            remove.mutate(table.id, {
              onSuccess: () => {
                void navigate('/tables');
                queryClient.removeQueries({ queryKey: tableKey(table.id) });
              },
            })
          }
        />
      </header>
      <ServerError error={remove.error} />
      <CombatEntry table={table} />
      <RenameForm table={table} />
      <hr className="border-t-2 border-rule" />
      <h2 className="text-2xl text-primary">{t('tables.characters')}</h2>
      {table.characters.length === 0 ? (
        <p className="text-muted-foreground">{t('tables.noCharacters')}</p>
      ) : (
        <ul className="space-y-2">
          {table.characters.map((character) => (
            <CharacterRow key={character.id} tableId={table.id} character={character} />
          ))}
        </ul>
      )}
      <CharacterForm
        title={t('tables.addCharacter')}
        submitLabel={t('tables.addCharacter')}
        pending={add.isPending}
        error={add.error}
        onSubmit={(values, reset) => add.mutate(values, { onSuccess: reset })}
      />
    </section>
  );
}

/** "Start combat", or "Back to combat (CODE)" while the table has a live one. */
function CombatEntry({ table }: { table: TableDetail }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const start = useStartCombat(table.id);
  // The server sends `null` when no combat is live (the generated type only says "optional").
  const live = table.activeSession;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {live != null ? (
        <Button asChild>
          <Link to={`/combat/${live.code}`}>{t('dmCombat.backToCombat', { code: live.code })}</Link>
        </Button>
      ) : (
        <Button
          disabled={start.isPending}
          onClick={() =>
            start.mutate(undefined, { onSuccess: (created) => void navigate(`/combat/${created.joinCode}`) })
          }
        >
          {t('dmCombat.startCombat')}
        </Button>
      )}
      <ServerError error={start.error} />
    </div>
  );
}

function RenameForm({ table }: { table: TableDetail }) {
  const { t } = useTranslation();
  const rename = useRenameTable(table.id);
  const form = useForm<TableValues>({ resolver: zodResolver(tableSchema), values: { name: table.name } });
  const error = form.formState.errors.name?.message;
  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) => rename.mutate(values.name))}
      className="flex flex-wrap items-end gap-2"
    >
      <div className="min-w-60 flex-1">
        <Field id="table-name" label={t('tables.name')} error={error}>
          <Input
            id="table-name"
            aria-invalid={Boolean(error)}
            aria-describedby="table-name-error"
            {...form.register('name')}
          />
        </Field>
      </div>
      <Button type="submit" variant="outline" disabled={rename.isPending}>
        {t('tables.rename')}
      </Button>
      <div className="basis-full">
        <ServerError error={rename.error} />
      </div>
    </form>
  );
}

function CharacterRow({ tableId, character }: { tableId: string; character: Character }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const update = useUpdateCharacter(tableId);
  const remove = useRemoveCharacter(tableId);

  if (editing) {
    return (
      <li aria-label={character.name}>
        <CharacterForm
          title={t('common.edit')}
          submitLabel={t('tables.saveCharacter')}
          defaultValues={{
            name: character.name,
            maxHp: character.maxHp,
            ac: character.ac,
            dexModifier: character.dexModifier,
          }}
          pending={update.isPending}
          error={update.error}
          onSubmit={(values) =>
            update.mutate({ characterId: character.id, body: values }, { onSuccess: () => setEditing(false) })
          }
          onCancel={() => {
            update.reset();
            setEditing(false);
          }}
        />
      </li>
    );
  }

  return (
    <li
      aria-label={character.name}
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-4 py-2"
    >
      <span>
        <span className="font-medium text-primary">{character.name}</span>{' '}
        <span className="text-sm text-muted-foreground">
          {`${t('monsters.hp')} ${character.maxHp} · ${t('monsters.ac')} ${character.ac} · ${t('tables.character.dexShort')} ${formatBonus(character.dexModifier)}`}
        </span>
      </span>
      <span className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
          {t('common.edit')}
        </Button>
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="sm">
              {t('tables.removeCharacter')}
            </Button>
          }
          title={t('tables.confirmRemoveCharacter', { name: character.name })}
          confirmLabel={t('tables.removeCharacter')}
          onConfirm={() => remove.mutate(character.id)}
        />
      </span>
      <ServerError error={update.error ?? remove.error} />
    </li>
  );
}
