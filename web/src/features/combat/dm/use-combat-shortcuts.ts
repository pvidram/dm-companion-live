import { useEffect } from 'react';

/** The id of the amount field of the combatant panel: `D` moves the focus to it. */
export const AMOUNT_INPUT_ID = 'combatant-amount';

const TYPING = 'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"]';

export interface ShortcutOptions {
  /** `N` advances the turn only while the combat is active. */
  canAdvance: boolean;
  pending: boolean;
  onNextTurn: () => unknown;
}

/** `N` = next turn, `D` = focus the damage field. Ignored while typing, in dialogs and with modifier keys. */
export function useCombatShortcuts({ canAdvance, pending, onNextTurn }: ShortcutOptions): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A held key repeats: one press is one command (a turn advanced twice cannot be undone).
      if (event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.target instanceof Element && event.target.closest(TYPING)) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 'n' && canAdvance) {
        event.preventDefault();
        if (!pending) {
          void onNextTurn();
        }
      } else if (key === 'd') {
        const input = document.getElementById(AMOUNT_INPUT_ID);
        if (input) {
          event.preventDefault();
          input.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canAdvance, pending, onNextTurn]);
}
