// Shared logic of the tuning sliders.
const stepDown = (v) => Math.floor(v * 100 + 1e-6) / 100;
const stepUp = (v) => Math.ceil(v * 100 - 1e-6) / 100;

/** Slider limits as a fraction of the range, the way the game stores setups (-1 to +1). */
export function limits(range) {
  const span = range.max - range.min;
  const lo = Math.max(-1, stepUp((range.min - range.ref) / span));
  const hi = Math.min(1, stepDown((range.max - range.ref) / span));
  return [lo, hi > lo ? hi : lo + 0.01];
}

export const rangeOf = (analysis, id) => (id >= 10 && id <= 15 ? analysis.assembled.ranges[id] : analysis.prep.singles[id]);

/** One control that moves several sliders together (for example all springs and shocks). */
export function group(analysis, ids) {
  const active = ids.filter((id) => rangeOf(analysis, id));
  if (!active.length) return null;
  const all = active.map((id) => limits(rangeOf(analysis, id)));
  const min = Math.min(...all.map((l) => l[0]));
  const max = Math.max(...all.map((l) => l[1]));
  const value = analysis.config.tune.s[active[0]] ?? 0;
  const apply = (v) => (tune) => ({
    ...tune,
    s: { ...tune.s, ...Object.fromEntries(active.map((id, i) => [id, Math.min(all[i][1], Math.max(all[i][0], v))])) },
  });
  return { min, max, value, apply, ids: active };
}
