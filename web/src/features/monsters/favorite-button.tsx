import { Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { cn } from '@/shared/ui/cn';
import { useToggleFavorite } from './api';

export function FavoriteButton({ slug, isFavorite }: { slug: string; isFavorite: boolean }) {
  const { t } = useTranslation();
  const toggle = useToggleFavorite(slug);
  const shown = toggle.isPending && toggle.variables !== undefined ? toggle.variables : isFavorite;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-pressed={shown}
      aria-label={shown ? t('monsters.unfavorite') : t('monsters.favorite')}
      onClick={() => toggle.mutate(!shown)}
    >
      <Star aria-hidden className={cn('size-5', shown && 'fill-current')} />
    </Button>
  );
}
