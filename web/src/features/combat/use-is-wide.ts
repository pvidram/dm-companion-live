import { useSyncExternalStore } from 'react';

const WIDE = '(min-width: 1024px)';
const hasMatchMedia = () => typeof window.matchMedia === 'function';

function subscribe(onChange: () => void): () => void {
  if (!hasMatchMedia()) {
    return () => undefined;
  }

  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Desktop layout (three columns) from 1024 px up. A browser without `matchMedia` (jsdom) counts as wide. */
export function useIsWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (hasMatchMedia() ? window.matchMedia(WIDE).matches : true),
    () => true,
  );
}
