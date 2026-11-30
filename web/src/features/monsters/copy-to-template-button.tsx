import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useLanguage } from '@/shared/i18n/use-language';
import { Button } from '@/shared/ui/button';
import { notifyError } from '@/shared/ui/toast';
import { useCopyToTemplate } from './templates-api';

export function CopyToTemplateButton({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const navigate = useNavigate();
  const copy = useCopyToTemplate();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={copy.isPending}
      onClick={() =>
        copy.mutate(
          { slug, lang },
          {
            onSuccess: (template) => void navigate(`/monsters/templates/${template.id}?tab=templates`),
            onError: (error) => notifyError(error),
          },
        )
      }
    >
      {t('monsters.copyToTemplate')}
    </Button>
  );
}
