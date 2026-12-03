// The page on screen is in the address behind "#", so the back button and a reload keep it.
import { useEffect, useSyncExternalStore } from 'react';

const subscribe = (changed) => {
  addEventListener('hashchange', changed);
  return () => removeEventListener('hashchange', changed);
};

/** The chosen page out of `pages`; the first one for anything else. */
export function usePage(pages) {
  const hash = useSyncExternalStore(subscribe, () => location.hash.slice(1));
  const page = pages.includes(hash) ? hash : pages[0];
  // The braces matter: newer browsers answer scrollTo with a promise, which React would take for a clean-up.
  useEffect(() => { scrollTo(0, 0); }, [page]);
  return page;
}
