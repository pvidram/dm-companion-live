import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import type { Template } from '@/shared/api/types';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { QueryState } from '@/shared/ui/query-state';
import { ServerError } from '@/shared/ui/server-error';
import { StatBlock } from '@/shared/ui/stat-block';
import { TemplateForm } from './template-form';
import { toTemplateInput, toTemplateValues } from './template-schema';
import {
  templateKey,
  useCreateTemplate,
  useDeleteTemplate,
  useTemplate,
  useUpdateTemplate,
} from './templates-api';

export function TemplateDetail({ id }: { id: string }) {
  return id === 'new' ? <NewTemplate /> : <ExistingTemplate id={id} />;
}

function NewTemplate() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateTemplate();
  return (
    <TemplateForm
      title={t('monsters.templates.new')}
      pending={create.isPending}
      error={create.error}
      onSubmit={(values) =>
        create.mutate(toTemplateInput(values), {
          onSuccess: (template) => void navigate(`/monsters/templates/${template.id}?tab=templates`),
        })
      }
    />
  );
}

function ExistingTemplate({ id }: { id: string }) {
  const template = useTemplate(id);
  return <QueryState query={template}>{(data) => <TemplateView key={data.id} template={data} />}</QueryState>;
}

function TemplateView({ template }: { template: Template }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const update = useUpdateTemplate(template.id);
  const remove = useDeleteTemplate();
  const queryClient = useQueryClient();

  if (editing) {
    return (
      <TemplateForm
        title={t('common.edit')}
        defaultValues={toTemplateValues(template)}
        pending={update.isPending}
        error={update.error}
        onSubmit={(values) => update.mutate(toTemplateInput(values), { onSuccess: () => setEditing(false) })}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <div className="space-y-2">
      <StatBlock
        name={template.name}
        subtitle={t('monsters.templateSubtitle')}
        ac={template.ac}
        hpAverage={template.maxHp}
        hpFormula={template.hpFormula}
        initiativeBonus={template.initiativeBonus}
        notes={template.notes}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              {t('common.edit')}
            </Button>
            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="sm">
                  {t('monsters.templates.delete')}
                </Button>
              }
              title={t('monsters.templates.confirmDelete')}
              confirmLabel={t('common.delete')}
              onConfirm={() =>
                remove.mutate(template.id, {
                  onSuccess: () => {
                    void navigate('/monsters?tab=templates');
                    queryClient.removeQueries({ queryKey: templateKey(template.id) });
                  },
                })
              }
            />
          </>
        }
      />
      <ServerError error={remove.error} />
    </div>
  );
}
