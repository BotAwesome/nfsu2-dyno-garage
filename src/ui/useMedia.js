// For what a phone shows differently in the markup itself; pure looks stay in the style sheet.
import { useCallback, useSyncExternalStore } from 'react';

/** Narrower than a tablet held upright. The style sheet uses the same width. */
export const PHONE = '(width < 48rem)';

export function useMedia(query) {
  const subscribe = useCallback((changed) => {
    const list = matchMedia(query);
    list.addEventListener('change', changed);
    return () => list.removeEventListener('change', changed);
  }, [query]);
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}

/** Scrolls an element into view, gently unless the player asked for less motion. */
export const reveal = (element, block) =>
  element?.scrollIntoView({ block, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
