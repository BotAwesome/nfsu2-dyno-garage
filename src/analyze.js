// Bundles all calculations for one setup. Used by the display, the dyno history and the comparison table.
import { dynoCurve, dynoSummary, gameDynoTest } from './physics/dyno.js';
import { midTorque, telemetry } from './physics/model.js';
import { gameResults } from './physics/results.js';
import { TYPES } from './physics/build.js';
import { assemble, emptyTune, prepare, singleValue } from './physics/tuning.js';

export function analyze(game, config) {
  const prep = prepare(game, config);
  const assembled = assemble(prep, config);
  const reference = assemble(prep, { ...config, tune: emptyTune() });
  // The dyno in the garage calculates without the hidden race type factors.
  const garage = assemble(prep, { ...config, mode: 'circuit' });
  const { R, ranges } = assembled;
  const results = gameResults(garage.R, prep.dataset.bars);
  return {
    config, prep, assembled, R, R0: reference.R, garage: garage.R,
    summary: dynoSummary(R),
    midNm: midTorque(R),
    game: gameDynoTest(garage.R, game.exe),
    results,
    // The lap model has its own estimate of the top speed; the game's own value replaces it.
    t: { ...telemetry(R, reference.R, ranges, config.mode), vmax: results.topSpeed * 3.6 },
  };
}

/** The value a slider sets (before unique bonuses and race type factors). null = locked. */
export function sliderValue(analysis, id) {
  const { assembled, config, prep, R } = analysis;
  if (id >= 10 && id <= 15) return assembled.ranges[id] ? R.trans.gears[id - 10] : null;
  const range = prep.singles[id];
  if (!range) return null;
  const frac = config.tune.s[id] ?? 0;
  return frac ? singleValue(range, frac) : range.ref;
}

/** NOS boost factor belonging to the slider position. */
export function nosBoost(analysis) {
  const { prep, R } = analysis;
  const duration = prep.singles[16];
  const boost = prep.singles[17];
  if (!duration || !boost) return R.nos.boost;
  const t = (sliderValue(analysis, 16) - duration.ref) / (duration.max - duration.min);
  return Math.min(boost.max, Math.max(boost.min, boost.ref - t * (boost.max - boost.min)));
}

/** Which package level unlocks a slider? Derived from the game data. */
export function unlockInfo(dataset, id) {
  const parts = new Set(dataset.sliders.filter((r) => r.stat === id).map((r) => r.part));
  const pack = dataset.packages
    .filter((p) => p.level >= 1 && p.level <= 3 && p.parts.some((part) => parts.has(part.id)))
    .sort((a, b) => a.level - b.level)[0];
  return pack ? { type: TYPES[pack.type], level: pack.level } : null;
}

export const signature = (config) => JSON.stringify(config);

/** One dyno run, as shown on the results screen. */
export function snapshot(game, config) {
  const a = analyze(game, config);
  const { nm, nmRpm, kw, kwRpm } = a.summary;
  const { rating, accelBar, topBar, handlingBar } = a.results;
  return {
    signature: signature(config),
    t60: a.game.t60, t100: a.game.t100, vmax: a.t.vmax, rating, nm, nmRpm, kw, kwRpm,
    accel: accelBar, top: topBar, handling: handlingBar,
    curve: dynoCurve(a.R),
  };
}
