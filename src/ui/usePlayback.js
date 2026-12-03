import { useEffect, useState } from 'react';

/** Runs from 0 to 1 whenever `id` changes; finished immediately with reduced motion. */
export function usePlayback(id, duration = 2400) {
  const [state, setState] = useState({ id: null, progress: 1 });
  useEffect(() => {
    if (!id || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setState({ id, progress: 1 });
      return undefined;
    }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      setState({ id, progress });
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    setState({ id, progress: 0 });
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [id, duration]);
  // A new id counts as not started until the effect has run.
  return state.id === id ? state.progress : id ? 0 : 1;
}
