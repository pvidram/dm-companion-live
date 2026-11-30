import { useTranslation } from 'react-i18next';
import { CONDITIONS } from './conditions';

export interface ConditionPickerProps {
  selected: readonly string[];
  disabled?: boolean;
  /** Receives the whole new list of condition names. */
  onChange: (conditions: string[]) => void;
}

/** The 15 conditions as checkboxes. The checkboxes show what the server says: they change when it broadcasts. */
export function ConditionPicker({ selected, disabled = false, onChange }: ConditionPickerProps) {
  const { t } = useTranslation();
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{t('combat.conditionsLabel')}</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
        {CONDITIONS.map((name) => (
          <label key={name} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(name)}
              disabled={disabled}
              onChange={(event) =>
                onChange(event.target.checked ? [...selected, name] : selected.filter((c) => c !== name))
              }
            />
            {t(`combat.conditions.${name}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
