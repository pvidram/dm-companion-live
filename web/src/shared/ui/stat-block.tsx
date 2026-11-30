import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { abilityModifier, formatBonus } from './stat-block-format';

export interface StatBlockDetail {
  label: string;
  text: string;
}

export interface StatBlockSection {
  kind: string;
  entries: readonly { name?: string | null; text: string }[];
}

export interface StatBlockProps {
  name: string;
  subtitle: string;
  ac: number;
  hpAverage: number;
  hpFormula?: string | null;
  initiativeBonus: number;
  abilities?: readonly number[];
  details?: readonly StatBlockDetail[];
  sections?: readonly StatBlockSection[];
  notes?: string;
  actions?: ReactNode;
}

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

/** A monster's stat block in the style of the printed manuals. */
export function StatBlock({
  name,
  subtitle,
  ac,
  hpAverage,
  hpFormula,
  initiativeBonus,
  abilities,
  details,
  sections,
  notes,
  actions,
}: StatBlockProps) {
  const { t } = useTranslation();
  return (
    <article
      aria-labelledby="stat-block-name"
      className="rounded-md border border-border bg-card p-4 shadow-sm"
    >
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 id="stat-block-name" className="text-2xl text-primary">
            {name}
          </h2>
          <p className="text-sm italic text-muted-foreground">{subtitle}</p>
        </div>
        {actions ? <div className="flex gap-1">{actions}</div> : null}
      </header>
      <Rule />
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
        <dt className="font-bold text-primary">{t('monsters.ac')}</dt>
        <dd>{ac}</dd>
        <dt className="font-bold text-primary">{t('monsters.hp')}</dt>
        <dd>{hpFormula ? `${hpAverage} (${hpFormula})` : hpAverage}</dd>
        <dt className="font-bold text-primary">{t('monsters.initiative')}</dt>
        <dd>{formatBonus(initiativeBonus)}</dd>
      </dl>
      {abilities?.length === 6 ? (
        <>
          <Rule />
          <dl className="grid grid-cols-3 gap-2 text-center text-sm sm:grid-cols-6">
            {ABILITIES.map((key, index) => {
              const score = abilities[index] ?? 10;
              return (
                <div key={key}>
                  <dt className="font-bold text-primary">{t(`monsters.abilities.${key}`)}</dt>
                  <dd>{`${score} (${formatBonus(abilityModifier(score))})`}</dd>
                </div>
              );
            })}
          </dl>
        </>
      ) : null}
      {details?.length ? (
        <>
          <Rule />
          <dl className="space-y-1 text-sm">
            {details.map((detail) => (
              <div key={detail.label}>
                <dt className="inline font-bold text-primary">{detail.label} </dt>
                <dd className="inline">{detail.text}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      {sections?.map((section) => (
        <section key={section.kind} className="mt-4">
          <h3 className="border-b border-rule text-lg text-primary">
            {t(`monsters.sections.${section.kind}`)}
          </h3>
          {section.entries.map((entry, index) => (
            <p key={index} className="mt-2 text-sm whitespace-pre-line">
              {entry.name ? (
                <b>
                  <i>{`${entry.name}.`}</i>
                </b>
              ) : null}{' '}
              {entry.text}
            </p>
          ))}
        </section>
      ))}
      {notes ? (
        <>
          <Rule />
          <p className="text-sm whitespace-pre-line">{notes}</p>
        </>
      ) : null}
    </article>
  );
}

function Rule() {
  return <hr className="my-3 border-t-2 border-rule" />;
}
