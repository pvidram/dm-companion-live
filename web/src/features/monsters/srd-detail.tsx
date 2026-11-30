import { useLanguage } from '@/shared/i18n/use-language';
import { QueryState } from '@/shared/ui/query-state';
import { StatBlock } from '@/shared/ui/stat-block';
import { useSrdMonster } from './api';
import { CopyToTemplateButton } from './copy-to-template-button';
import { FavoriteButton } from './favorite-button';

export function SrdDetail({ slug }: { slug: string }) {
  const lang = useLanguage();
  const monster = useSrdMonster(slug, lang);
  return (
    <QueryState query={monster}>
      {(m) => (
        <StatBlock
          name={m.name}
          subtitle={m.statBlock.subtitle}
          ac={m.ac}
          hpAverage={m.hpAverage}
          hpFormula={m.hpFormula}
          initiativeBonus={m.initiativeBonus}
          abilities={m.abilities}
          details={m.statBlock.details}
          sections={m.statBlock.sections}
          actions={
            <>
              <CopyToTemplateButton slug={m.slug} />
              <FavoriteButton slug={m.slug} isFavorite={m.isFavorite} />
            </>
          }
        />
      )}
    </QueryState>
  );
}
