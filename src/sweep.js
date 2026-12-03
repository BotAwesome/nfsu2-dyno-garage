// Auto tune: one race type, or all of them for the same car and parts.
import { analyze, signature } from './analyze.js';
import { MODES } from './physics/model.js';
import { optimize } from './physics/optimizer.js';
import { emptyTune } from './physics/tuning.js';
import { setupKey } from './state.js';

/** What got better, by the goal of the race type: [kind, values]. */
function gain(game, before, after) {
  const a = analyze(game, before);
  const b = analyze(game, after);
  const mode = after.mode;
  if (mode === 'drift') {
    return b.t.driftScore > a.t.driftScore ? ['drift', { a: a.t.driftScore, b: b.t.driftScore }] : ['balance'];
  }
  const v = mode === 'streetx' ? a.t.t40160 - b.t.t40160 : a.t.track.time - b.t.track.time;
  return v > 0.005 ? [mode, { v }] : ['balance'];
}

/** Optimizes one race type. `message` is null if nothing better was found; `after` is then `before`. */
export function tuneOne(game, before, options) {
  const found = optimize(game, before, options);
  const better = found.variables > 0 && found.bestCost < found.startCost - 1e-6;
  const after = better ? { ...before, tune: found.tune } : before;
  return {
    before, after, evals: found.evals, ms: found.ms, variables: found.variables,
    message: better ? gain(game, before, after) : null,
  };
}

/** Which results of the optimizer belong to the setup on screen. */
export function onScreen(result, sweep, owner, config) {
  const single = result && result.after.carId === config.carId && setupKey(result.after) === setupKey(config) ? result : null;
  const swept = sweep && sweep.owner === owner && signature(sweep.runs[config.mode].after) === signature(config) ? sweep : null;
  return { single, swept, compared: single ?? (swept?.runs[config.mode].message ? swept.runs[config.mode] : null) };
}

const build = (c) => JSON.stringify([c.dataset, c.sandbox, c.levels, c.parts ?? null, Object.keys(c.uniques).filter((key) => c.uniques[key]).sort()]);

/** The tuning each race type starts from: what was filed for it with the same parts, else default sliders. */
export function storedTunes(setups, config) {
  return Object.fromEntries(MODES.map((mode) => {
    if (mode === config.mode) return [mode, config.tune];
    const kept = setups[setupKey({ ...config, mode })];
    return [mode, kept && build(kept) === build(config) ? kept.tune : emptyTune()];
  }));
}

/** Files one tuning per race type for the car and parts of `config`; the race type on screen stays. */
export function fileTunes(store, config, tunes) {
  const setups = { ...store.setups };
  // Stock entries are filed too: without one, switching the race type would carry the sliders over.
  for (const mode of MODES) setups[setupKey({ ...config, mode })] = { ...config, mode, tune: tunes[mode] };
  return { current: { ...config, tune: tunes[config.mode] }, setups };
}

/** Takes `fileTunes` back for this car and leaves the setups of all other cars alone. */
export function restoreCar(store, before) {
  const car = before.current.carId;
  const setups = { ...store.setups };
  for (const mode of MODES) {
    const key = setupKey({ carId: car, mode });
    if (before.setups[key]) setups[key] = before.setups[key];
    else delete setups[key];
  }
  if (store.current.carId !== car) return { current: store.current, setups };
  const mode = store.current.mode;
  const current = mode === before.current.mode ? before.current : setups[setupKey({ carId: car, mode })] ?? { ...before.current, mode, tune: emptyTune() };
  return { current, setups };
}
