// Slider-Freischaltung, Slider-Grenzen und das Dyno-Nullsummen-System aus speed2.exe.
import { applyMode, applyUniques, buildBase, clamp, cloneRuntime, reseatUniques } from './build.js';
import { curveAt, KW_PER_NM_RPM, nodeRpm, peakKw } from './dyno.js';

export const ECU = 23;
export const TURBO = 24;

/** Decimal places per slider id. Names live in the language files (key "slider.<id>"). */
export const SLIDERS = {
  0: { digits: 1 }, 4: { digits: 1 }, 1: { digits: 2 }, 5: { digits: 2 }, 2: { digits: 1 }, 6: { digits: 1 },
  3: { digits: 2 }, 7: { digits: 2 }, 8: { digits: 3 }, 9: { digits: 2 },
  10: { digits: 3 }, 11: { digits: 3 }, 12: { digits: 3 }, 13: { digits: 3 }, 14: { digits: 3 }, 15: { digits: 3 },
  16: { digits: 1 }, 18: { digits: 3 }, 19: { digits: 3 }, 20: { digits: 3 }, 21: { digits: 3 }, 22: { digits: 3 },
};
export const SINGLE_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 16, 18, 19, 20, 21, 22];
export const GEAR_IDS = [10, 11, 12, 13, 14, 15];

const PAIRS = { 0: [0, 4], 4: [0, 4], 2: [2, 6], 6: [2, 6], 3: [3, 7], 7: [3, 7], 21: [21, 22], 22: [21, 22] };
export const GEAR_GAP = 0.05;
const STAGE3 = [3, 3, 3, 3, 3, 3, 3, 3, 3, 3];

/** Die Slider-Regel mit der hoechsten Prioritaet unter den verbauten Teilen (FUN_0059ae40). */
function ruleFor(dataset, owned, stat) {
  let best = null;
  for (const r of dataset.sliders) {
    if (r.stat === stat && owned.has(r.part) && (!best || r.prio > best.prio)) best = r;
  }
  return best;
}

/** Single precision, as the game calculates: halves of a slider step round the same way only so. */
const f = Math.fround;
export { adjust, rawBounds, setGear, singleRange };

const minMax = (values) => [Math.min(...values), Math.max(...values)];
const avg = (a, b) => (a + b) / 2;

function read(R, id) {
  if (id <= 7 && id % 4 === 3) return R.car.wheels[id === 3 ? 0 : 2].ride - R.ride[id >> 2];
  if (id <= 6) {
    const s = R.susp[id >> 2];
    const k = id % 4;
    return k === 0 ? s[1] : k === 1 ? avg(s[2], s[3]) : s[4];
  }
  if (id === 8) return R.steering;
  if (id === 9) return R.trans.final;
  if (id >= 10 && id <= 15) return R.trans.gears[id - 10];
  if (id === 16) return R.nos.cap;
  if (id === 17) return R.nos.boost;
  if (id === 18) return R.brake[2];
  if (id === 19) return avg(R.tires.dynGrip, R.tires.steerResp);
  if (id === 20) return avg(R.tires.break1, R.tires.break2);
  return R.df[id - 21];
}

/** Absolute Grenzen aus Serien- und Tuning-Werten (FUN_005aca50), ohne Regel-Korrektur. */
function rawBounds(R, id) {
  const c = R.car;
  switch (id) {
    case 0: case 4: return minMax([c.susp[0][1], c.susp[1][1], c.suspTop[0][1], c.suspTop[1][1]]);
    case 1: case 5: {
      const a = id === 1 ? 0 : 1;
      return [avg(c.susp[a][2], c.susp[a][3]), avg(c.suspTop[a][2], c.suspTop[a][3])];
    }
    case 2: case 6: return minMax([c.susp[0][4], c.susp[1][4], c.suspTop[0][4], c.suspTop[1][4]]);
    case 3: case 7: return minMax([-c.rideReduce[0], -c.rideReduce[1], 0]);
    case 8: return minMax([c.steering, c.steeringTop]);
    case 9: return minMax([c.trans.final, c.transLv[2].final]);
    case 17: return [0.1, 0.9];
    case 18: return [0, 1];
    case 19: return [avg(c.tires.dynGrip, c.tires.steerResp), avg(c.tiresTop.dynGrip, c.tiresTop.steerResp)];
    case 20: return [avg(c.tires.break1, c.tires.break2), avg(c.tiresTop.break1, c.tiresTop.break2)];
    default: return minMax([
      c.downforce[0], c.downforce[0] + c.aeroBase[0] + c.aeroTop[0],
      c.downforce[1], c.downforce[1] + c.aeroBase[1] + c.aeroTop[1],
    ]);
  }
}

function adjust([lo, hi], rule) {
  if (!rule) return [lo, hi];
  if (rule.mode === 2 || rule.mode === 3) return [lo + (hi - lo) * rule.down, hi + (hi - lo) * rule.up];
  // Mode 4 only ever widens the full range (FUN_0059b160); the slider limits are the rule itself.
  if (rule.mode === 4) return [Math.min(lo, rule.down), Math.max(hi, rule.up)];
  return [lo + rule.down, hi + rule.up];
}

/** Endgueltige Grenzen relativ zum Ausgangswert (FUN_005b2980). */
function finalBounds(rule, lo, hi, ref, id) {
  const inverted = id === 3 || id === 7 || id === 9;
  const [down, up, start] = [f(rule.down), f(rule.up), f(ref)];
  let min = f(lo);
  let max = f(hi);
  if (rule.mode === 4) { min = down; max = up; }
  else if (rule.mode === 1) { min = Math.max(min, f(start + down)); max = Math.min(max, f(start + up)); }
  else if (rule.mode === 0) {
    if (inverted) min = Math.max(min, f(start - up));
    else max = Math.min(max, f(start + up));
  } else if (rule.mode === 2) {
    const reach = f(f(max - min) * up);
    if (inverted) min = Math.max(min, f(start - reach));
    else max = Math.min(max, f(reach + start));
  }
  if (max < min) [min, max] = [max, min];
  if (max === min) max = f(min + f(0.01));
  return [min, max];
}

function singleRange(R, base, dataset, rule, id) {
  let abs;
  if (id >= 10 && id <= 15) {
    // Ratios at which the redline is reached at 250 and at 2.5 mph (FUN_0059b5c0).
    const s = f(R.trans.split);
    const [front, rear] = [f(R.radiusF), f(R.radiusR)];
    const radius = s < f(0.2) ? front : s > f(0.8) ? rear : f(f(f(1 - s) * front) + f(rear * s));
    const spin = f(f(R.rpm[1]) * f(0.10471966862678528));
    const at = (v) => f(radius * f(spin / f(f(R.trans.final) * f(v))));
    abs = [at(111.75682067871094), at(1.1175681352615356)];
  } else if (id === 16) abs = [1, 11];
  else abs = adjust(rawBounds(base, id), rule);
  const refs = (PAIRS[id] ?? [id]).map((k) => read(base, k));
  const ref = id === 3 || id === 7 ? Math.min(...refs) : Math.max(...refs);
  const [min, max] = finalBounds(rule, abs[0], abs[1], ref, id);
  return { min, max, ref: read(base, id) };
}

function write(R, id, value, range) {
  const c = R.car;
  const span = range.abs;
  if (id <= 7 && id % 4 === 3) R.ride[id >> 2] = c.wheels[id === 3 ? 0 : 2].ride - value;
  else if (id === 1 || id === 5) {
    const a = id === 1 ? 0 : 1;
    const t = (value - span[0]) / (span[1] - span[0] || 1);
    for (const k of [2, 3]) R.susp[a][k] = c.susp[a][k] + (c.suspTop[a][k] - c.susp[a][k]) * t;
  } else if (id <= 6) R.susp[id >> 2][id % 4 === 0 ? 1 : 4] = value;
  else if (id === 8) R.steering = value;
  else if (id === 9) { R.trans.final2 += value - R.trans.final; R.trans.final = value; }
  else if (id >= 10 && id <= 15) R.trans.gears[id - 10] = value;
  else if (id === 16) R.nos.cap = value;
  else if (id === 17) R.nos.boost = value;
  else if (id === 18) R.brake[2] = value;
  else if (id === 19 || id === 20) {
    const keys = id === 19 ? ['dynGrip', 'steerResp'] : ['break1', 'break2'];
    const t = (value - span[0]) / (span[1] - span[0] || 1);
    for (const k of keys) R.tires[k] = c.tires[k] + (c.tiresTop[k] - c.tires[k]) * t;
  } else R.df[id - 21] = value;
}

/** Grenzen eines ECU- oder Turbo-Balkens inklusive Leistungsdeckel (FUN_005aca50, FUN_005ace80). */
function curveRanges(base, rule, id) {
  const c = base.car;
  const ref = id === ECU ? curveOf(base, 'ecu') : curveOf(base, 'turbo');
  const values = [];
  for (let i = 0; i < 9; i++) {
    if (id === ECU) values.push(c.torque[i], c.torque[i] + c.engTop.torque[i] + c.ecuTop.torque[i]);
    else values.push(c.turbo[i], c.turboTop[i]);
  }
  const [absLo, absHi] = adjust(minMax(values), rule);
  const [idle, , max] = base.rpm;
  const refPeak = peakKw(ref, idle, max).kw;
  const refTop = Math.max(0, ...ref);
  return ref.map((r, i) => {
    let hi = Math.min(absHi, refTop);
    const omega = nodeRpm(base.rpm, i) * KW_PER_NM_RPM * 1000;
    if (hi * omega > refPeak) hi = refPeak / omega;
    const lo = Math.max(0, absLo);
    hi = Math.max(0, hi);
    const [min, top] = finalBounds(rule, lo, hi, r, id);
    return { min, max: top, ref: r };
  });
}

const target = (range, frac) => clamp(range.ref + frac * (range.max - range.min), range.min, range.max);
/** Regleranteil zu einem Wert. Feine Auflösung, damit kleine Nachbar-Anteile beim Ziehen nicht verloren gehen. */
export const toFraction = (range, value) => clamp(Math.round(((value - range.ref) / (range.max - range.min)) * 1e6) / 1e6, -1, 1);

/** Ein unberührter Balken behält exakt den Ausgangswert, auch wenn er knapp über dem Deckel liegt. */
const barValue = (range, frac) => (frac ? target(range, frac) : range.ref);

export const emptyTune = () => ({ s: {}, ecu: new Array(9).fill(0), turbo: new Array(9).fill(0) });

/** Alles, was nur von Fahrzeug und Ausbaustufe abhaengt. Wird vom Optimizer wiederverwendet. */
export function prepare(game, config) {
  const dataset = game[config.dataset];
  const car = dataset.cars.find((c) => c.id === config.carId) ?? dataset.cars[0];
  const base = buildBase(car, dataset, config.levels, config.parts);
  // The sliders start from the car as it is after the unique bonuses came off again.
  reseatUniques(base, config.uniques);
  const unlockParts = config.sandbox ? installedFromStage3(dataset) : base.owned;
  const rules = {};
  for (let id = 0; id <= 24; id++) rules[id] = ruleFor(dataset, unlockParts, id);
  const gearCount = base.trans.gears.filter((g) => g !== 0).length;
  const curves = {
    ecu: rules[ECU] ? curveRanges(base, rules[ECU], ECU) : null,
    turbo: rules[TURBO] ? curveRanges(base, rules[TURBO], TURBO) : null,
  };
  const singles = {};
  for (const id of SINGLE_IDS) {
    if (!rules[id] || (id === 16 && !base.nos.cap)) continue;
    const range = singleRange(base, base, dataset, rules[id], id);
    range.abs = id === 16 ? [range.min, range.max] : adjust(rawBounds(base, id), rules[id]);
    if (id === 1 || id === 5 || id === 19 || id === 20) range.abs = rawBounds(base, id);
    singles[id] = range;
  }
  if (singles[16]) singles[17] = singleRange(base, base, dataset, rules[17] ?? rules[16], 17);
  return { game, dataset, car, base, rules, gearCount, curves, singles };
}

function installedFromStage3(dataset) {
  const owned = new Set();
  STAGE3.forEach((level, type) => {
    for (let l = 1; l <= level; l++) {
      const pack = dataset.packages.find((p) => p.type === type && p.level === l);
      for (const part of pack?.parts ?? []) {
        part.removes.forEach((id) => owned.delete(id));
        owned.add(part.id);
      }
    }
  });
  return owned;
}

/**
 * Sets one gear like FUN_005b2ed0: it stays inside its limits and keeps a distance of 0.05 to its
 * neighbours by pushing them along. What a neighbour cannot give way is taken off this gear.
 * Returns that shortfall.
 */
function setGear(R, i, wanted, rangeOfGear) {
  const range = rangeOfGear(i);
  if (!range) return 0;
  const allowed = clamp(wanted, range.min, range.max);
  const delta = f(wanted - R.trans.gears[i]);
  if (delta === 0) return 0;
  let shortfall = f(wanted - allowed);
  const n = delta > 0 ? i - 1 : i + 1;
  if (n >= 0 && n < R.trans.gears.length) {
    const other = R.trans.gears[n];
    let pushed = other;
    if (n > i && other > f(allowed - f(GEAR_GAP))) pushed = f(allowed - f(GEAR_GAP));
    else if (n < i && other < f(allowed + f(GEAR_GAP))) pushed = f(allowed + f(GEAR_GAP));
    if (pushed !== other) shortfall = f(shortfall + setGear(R, n, pushed, rangeOfGear));
  }
  R.trans.gears[i] = f(wanted - shortfall);
  return shortfall;
}

const PERCENT = f(0.01);

/** A stored position as the game reads it back (FUN_0059aee0). */
function readPosition(frac) {
  const percent = frac * 100;
  const whole = Math.round(percent);
  return Math.abs(percent - whole) < 1e-9 ? f(whole * PERCENT) : f(frac);
}

/** A position as the game stores it: whole percent (FUN_0059af80). */
export const storedByte = (frac) => clamp(Math.trunc(f(f(f(frac) * 100) + 100.5)), 0, 200);
const storedPosition = (frac) => readPosition((storedByte(frac) - 100) / 100);

/**
 * The game sets all gears twice, in order, each from its starting value (FUN_005b4780). In the
 * second round every change rewrites the stored positions of all gears from their current values,
 * so later gears start from what the earlier ones left behind (FUN_005b4670).
 */
function applyGears(prep, R, ranges, frac) {
  const { base } = prep;
  const ids = Array.from({ length: prep.gearCount }, (_, i) => i).filter((i) => prep.rules[10 + i]);
  const rangeOfGear = (i) => (i < prep.gearCount && prep.rules[10 + i] ? singleRange(R, base, prep.dataset, prep.rules[10 + i], 10 + i) : null);
  const position = new Map(ids.map((i) => [i, readPosition(frac(10 + i))]));
  if (ids.some((i) => frac(10 + i) !== 0)) {
    const start = (i) => f(base.trans.gears[i]);
    const width = (range) => f(range.max - range.min);
    const wanted = (i, range) => f(start(i) + f(position.get(i) * width(range)));
    R.trans.gears = R.trans.gears.map(f);
    for (const i of ids) setGear(R, i, wanted(i, rangeOfGear(i)), rangeOfGear);
    for (const i of ids) {
      const range = rangeOfGear(i);
      setGear(R, i, clamp(wanted(i, range), range.min, range.max), rangeOfGear);
      for (const j of ids) {
        const other = rangeOfGear(j);
        const value = clamp(R.trans.gears[j], other.min, other.max);
        position.set(j, storedPosition(f(f(value - start(j)) / width(other))));
      }
    }
  }
  for (const i of ids) ranges[10 + i] = rangeOfGear(i);
  return position;
}

/** The nine values of a graph as the game reads them: engine torque without turbo, or the turbo. */
export const curveOf = (R, kind) => R.torque.map((v, i) => (kind === 'ecu' ? f(v - R.turbo[i]) : R.turbo[i]));

export function writeCurve(R, kind, values) {
  values.forEach((v, i) => {
    if (kind === 'ecu') R.torque[i] = f(v + R.turbo[i]);
    else {
      R.torque[i] = f(f(R.torque[i] - R.turbo[i]) + v);
      R.turbo[i] = v;
    }
  });
}

const within = (range, value) => clamp(value, f(range.min), f(range.max));
const barTarget = (range, frac) => f(f(f(f(range.max) - f(range.min)) * readPosition(frac)) + f(range.ref));

/** Wendet ein Setup in derselben Reihenfolge an wie das Spiel (FUN_005b4780, FUN_005b4dc0). */
export function assemble(prep, config) {
  const { base, game } = prep;
  const R = cloneRuntime(base);
  const ranges = {};
  const frac = (id) => config.tune.s[id] ?? 0;

  for (const [key, range] of Object.entries(prep.singles)) {
    const id = Number(key);
    if (id === 17) continue;
    ranges[id] = range;
    if (frac(id) !== 0) write(R, id, target(range, frac(id)), range);
  }
  if (ranges[16] && frac(16) !== 0) {
    // Kopplung aus FUN_005b3100: mehr Dauer bedeutet im gleichen Verhaeltnis weniger Schub.
    const dur = ranges[16];
    const boost = prep.singles[17];
    const t = (target(dur, frac(16)) - dur.ref) / (dur.max - dur.min);
    R.nos.boost = clamp(boost.ref - t * (boost.max - boost.min), boost.min, boost.max);
  }
  const gearPositions = prep.rules[10] ? applyGears(prep, R, ranges, frac) : new Map();

  const sumBefore = R.torque.reduce((a, b) => a + b, 0);
  for (const kind of ['ecu', 'turbo']) {
    const ranges = prep.curves[kind];
    if (!ranges) continue;
    // Bar by bar, and every time the game writes the whole curve back (FUN_005b2c00).
    const targets = curveOf(R, kind).map((v, i) => (config.tune[kind][i] ? within(ranges[i], barTarget(ranges[i], config.tune[kind][i])) : v));
    targets.forEach((value, bar) => {
      const values = curveOf(R, kind);
      values[bar] = value;
      writeCurve(R, kind, values);
    });
  }
  // FUN_0059b3c0: die Summe der neun Drehmomentwerte bleibt erhalten.
  const diff = sumBefore - R.torque.reduce((a, b) => a + b, 0);
  const renormNm = Math.abs(diff) > 0.001 ? (diff / 9) * 1000 : 0;
  if (renormNm) for (let i = 0; i < 9; i++) R.torque[i] = f(R.torque[i] + f(diff / 9));

  applyUniques(R, config.uniques);
  applyMode(R, config.mode, game.exe);
  return { R, ranges, curves: prep.curves, renormNm, gearPositions };
}

/**
 * Ein Balken wird bewegt (FUN_005b2c00): die direkten Nachbarn gehen um 25 % mit,
 * die naechsten sechs geben je 25 % ab. Reststuecke wandern auf weitere Balken.
 */
export function cascade(ranges, values, index, wanted, weights) {
  const next = [...values];
  const delta = f(wanted - next[index]);
  next[index] = wanted;
  let rest = delta;
  let offset = 0;
  let used = 0;
  for (let guard = 0; guard < 60 && used < 20 && Math.abs(rest) > 1e-7; guard++) {
    offset = -offset;
    if (offset >= 0) offset = offset + 1 > 8 ? 1 : offset + 1;
    const j = index + offset;
    if (j < 0 || j > 8) continue;
    let step = -rest;
    if (used < 9) {
      step = f(delta * (weights[used] ?? 0));
      if (rest <= 0) step = Math.max(step, rest);
      else step = Math.min(step, rest);
    }
    const moved = clamp(f(next[j] + step), f(ranges[j].min), f(ranges[j].max));
    rest = f(f(moved - next[j]) + rest);
    next[j] = moved;
    used++;
  }
  return next;
}

export function moveBar(ranges, fracs, index, newFrac, weights) {
  const values = ranges.map((r, i) => f(target(r, fracs[i])));
  const wanted = f(target(ranges[index], newFrac));
  if (Math.abs(wanted - values[index]) < 1e-7) return fracs;
  const next = cascade(ranges, values, index, wanted, weights);
  return next.map((v, i) => (v === values[i] ? fracs[i] : toFraction(ranges[i], v)));
}

export const curveValue = barValue;
export const singleValue = (range, frac) => target(range, frac);
export { readPosition, write };
export { curveAt };
