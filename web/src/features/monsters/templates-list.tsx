import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/shared/ui/button';
import { QueryState } from '@/shared/ui/query-state';
import { formatBonus } from '@/shared/ui/stat-block-format';
import { useTemplates } from './templates-api';

export function TemplatesList() {
  const { t } = useTranslation();
  const templates = useTemplates();
  return (
    <div className="space-y-3">
      <Button asChild variant="outline">
        <Link to="/monsters/templates/new?tab=templates">{t('monsters.templates.new')}</Link>
      </Button>
      <QueryState query={templates}>
        {(items) =>
          items.length === 0 ? (
            <p className="text-muted-foreground">{t('monsters.templates.empty')}</p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border bg-card">
              {items.map((template) => (
                <li key={template.id}>
                  <Link
                    to={{ pathname: `/monsters/templates/${template.id}`, search: 'tab=templates' }}
                    className="block px-3 py-2 hover:bg-accent"
                  >
                    <span className="block font-medium text-primary">{template.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {`${t('monsters.ac')} ${template.ac} · ${t('monsters.hp')} ${template.maxHp} · ${t('monsters.initiative')} ${formatBonus(template.initiativeBonus)}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </div>
  );
}
