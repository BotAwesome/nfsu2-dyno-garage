// The Performance Tuning menu of the game: which value each slider shows and what one button press
// does. Rebuilt from speed2.exe and checked against it (tools/headless/verify-menu.mjs).
import { bytesFromTune, tuneFromBytes } from '../save/tune.js';
import { clamp, cloneRuntime, reseatUniques } from './build.js';
import { adjust, assemble, cascade, curveOf, GEAR_IDS, prepare, rawBounds, readPosition, setGear, singleRange, storedByte, write, writeCurve } from './tuning.js';

const f = Math.fround;
const ECU = 23;
const TURBO = 24;
const AT = { [ECU]: 23, [TURBO]: 32 };

/** Pages and rows in the order of the game's menu. */
export const PAGES = [
  { key: 'suspension', ids: [3, 7, 0, 4, 1, 5, 2, 6, 8] },
  { key: 'drivetrain', ids: [10, 11, 12, 13, 14, 15, 9] },
  { key: 'aero', ids: [21, 22] },
  { key: 'tires', ids: [19, 20, 18] },
  { key: 'ecu', ids: [ECU] },
  { key: 'turbo', ids: [TURBO] },
  { key: 'nitrous', ids: [16] },
];

export const isGear = (id) => id >= 10 && id <= 15;
export const isGraph = (id) => id === ECU || id === TURBO;
export const byteAt = (id, bar = 0) => (isGraph(id) ? AT[id] + bar : id);

/** Whether the game shows this slider for the installed parts. */
export function has(menu, id) {
  const { prep } = menu;
  if (id === ECU) return !!prep.curves.ecu;
  if (id === TURBO) return !!prep.curves.turbo;
  if (isGear(id)) return !!prep.rules[id] && id - 10 < prep.gearCount;
  return !!prep.singles[id];
}

function rangeOf(menu, id, bar) {
  const { prep, R } = menu;
  if (isGraph(id)) return prep.curves[id === ECU ? 'ecu' : 'turbo'][bar];
  if (isGear(id)) return singleRange(R, prep.base, prep.dataset, prep.rules[id], id);
  return prep.singles[id];
}

/** Wheel radius and engine speed at redline, as the speed per gear needs them. */
function gearing(R) {
  const split = f(R.trans.split);
  const [front, rear] = [f(R.radiusF), f(R.radiusR)];
  const radius = split < f(0.2) ? front : split > f(0.8) ? rear : f(f(f(1 - split) * front) + f(rear * split));
  return { radius, spin: f(f(R.rpm[1]) * f(0.10471966862678528)), final: f(R.trans.final) };
}

/** Speed in m/s at redline for a gear ratio (FUN_0059b5c0). */
function speedOfRatio(R, ratio) {
  const { radius, spin, final } = gearing(R);
  return f(f(spin / f(final * ratio)) * radius);
}

function ratioOfSpeed(R, speed) {
  const { radius, spin, final } = gearing(R);
  return f(f(radius / speed) * f(spin / final));
}

/** The whole range between stock and the best parts, in raw values (FUN_005aca50). */
function fullRaw(menu, id) {
  const { prep, R } = menu;
  const c = prep.base.car;
  if (isGear(id)) {
    const { radius, spin, final } = gearing(R);
    const at = (v) => f(radius * f(spin / f(final * f(v))));
    return [at(111.75682067871094), at(1.1175681352615356)];
  }
  if (id === 16) return [1, 11];
  if (isGraph(id)) {
    const values = [];
    for (let i = 0; i < 9; i++) {
      if (id === ECU) values.push(f(c.torque[i]), f(f(f(c.ecuTop.torque[i]) + f(c.engTop.torque[i])) + f(c.torque[i])));
      else values.push(f(c.turbo[i]), f(c.turboTop[i]));
    }
    return adjust([Math.min(...values), Math.max(...values)], prep.rules[id]).map((v) => f(Math.max(0, v)));
  }
  // Shocks and tire grip: the game adjusts each of their two values and averages them.
  if (id === 1 || id === 5 || id === 19 || id === 20) return adjust(rawBounds(prep.base, id), prep.rules[id]).map(f);
  return prep.singles[id].abs.map(f);
}

const unitFactor = (id, metric) => {
  if (id === 3 || id === 7) return metric ? 100 : f(39.369998931884766);
  if (isGear(id)) return metric ? f(3.6) : f(2.236999988555908);
  if (isGraph(id)) return metric ? 1000 : f(1000 * f(0.7375621199607849));
  return 1;
};

/** Ends of the drawn scale in the units on screen (FUN_005b09a0). */
function scaleOf(menu, id) {
  const rule = menu.prep.rules[id];
  const [rawLo, rawHi] = fullRaw(menu, id);
  const convert = (raw) => f((isGear(id) ? speedOfRatio(menu.R, raw) : raw) * unitFactor(id, menu.metric));
  const fixed = (value, raw) => (f(value) === f(-99.99) ? convert(raw) : f(value));
  let lo = fixed(rule.dispMin, rawLo);
  let hi = fixed(rule.dispMax, rawHi);
  if (hi < lo) [lo, hi] = [hi, lo];
  if (lo === hi) hi = f(hi + f(0.01));
  return [lo, hi];
}

/** Linear map with the input held inside its range (FUN_00401790). */
function map(x, from, to, lo, hi) {
  const held = Math.min(to, Math.max(from, x));
  return f(f(f(hi - lo) * f(f(held - from) / f(to - from))) + lo);
}

function toShown(menu, id, raw) {
  let [a, b] = fullRaw(menu, id);
  if (a === b) b = f(b + f(0.01));
  const [lo, hi] = scaleOf(menu, id);
  if (!isGear(id)) return map(raw, a, b, lo, hi);
  let [slow, fast] = [speedOfRatio(menu.R, a), speedOfRatio(menu.R, b)];
  if (fast < slow) [slow, fast] = [fast, slow];
  return map(speedOfRatio(menu.R, raw), slow, fast, lo, hi);
}

function toRaw(menu, id, shownValue) {
  if (isGear(id)) return ratioOfSpeed(menu.R, f(shownValue * (menu.metric ? f(0.2777777910232544) : f(0.4470272660255432))));
  let [a, b] = fullRaw(menu, id);
  if (a === b) b = f(b + f(0.01));
  const [lo, hi] = scaleOf(menu, id);
  return map(shownValue, lo, hi, a, b);
}

/** Value of the stored position (FUN_005b3e40). */
export function shown(menu, id, bar = 0) {
  const range = rangeOf(menu, id, bar);
  const position = Math.min(1, Math.max(-1, readPosition((menu.bytes[byteAt(id, bar)] - 100) / 100)));
  const value = toShown(menu, id, f(f(f(f(range.max) - f(range.min)) * position) + f(range.ref)));
  if (isGraph(id)) return value;
  const [lo, hi] = scaleOf(menu, id);
  return Math.max(lo, Math.min(hi === 0 ? 1 : hi, value));
}

/** How far the slider goes with the installed parts, and the ends of its scale. */
export function limitsOf(menu, id, bar = 0) {
  const range = rangeOf(menu, id, bar);
  let low = toShown(menu, id, f(range.min));
  let high = toShown(menu, id, f(range.max));
  if (high < low) [low, high] = [high, low];
  if (low === high) high = f(high + f(0.01));
  const [scaleLow, scaleHigh] = scaleOf(menu, id);
  return { low, high, scaleLow, scaleHigh };
}

const positionByte = (value, range) => storedByte(f(f(value - f(range.ref)) / f(f(range.max) - f(range.min))));
const within = (value, range) => clamp(value, f(range.min), f(range.max));

function copy(menu) {
  return { ...menu, bytes: [...menu.bytes], R: cloneRuntime(menu.R) };
}

/** Writes a new raw value into the car and the stored positions (FUN_005b4670). */
function apply(menu, id, bar, raw) {
  const next = copy(menu);
  const { prep, R, bytes } = next;
  const range = rangeOf(next, id, bar);
  const value = within(raw, range);
  bytes[byteAt(id, bar)] = positionByte(value, range);

  if (isGear(id)) {
    const gearRange = (i) => (has(next, 10 + i) ? rangeOf(next, 10 + i) : null);
    R.trans.gears = R.trans.gears.map(f);
    setGear(R, id - 10, value, gearRange);
    for (const j of GEAR_IDS) {
      if (!has(next, j)) continue;
      const own = rangeOf(next, j);
      bytes[j] = positionByte(within(R.trans.gears[j - 10], own), own);
    }
  } else if (isGraph(id)) {
    const kind = id === ECU ? 'ecu' : 'turbo';
    const ranges = prep.curves[kind];
    writeCurve(R, kind, cascade(ranges, curveOf(R, kind), bar, value, prep.game.exe.redistribute));
    reseatUniques(R, next.config.uniques);
    curveOf(R, kind).forEach((v, i) => { bytes[byteAt(id, i)] = positionByte(within(v, ranges[i]), ranges[i]); });
  } else {
    write(R, id, value, range);
    if (id === 16) {
      // More duration takes boost away in the same proportion (FUN_005b3100).
      const boost = prep.singles[17];
      const t = (value - range.ref) / (range.max - range.min);
      R.nos.boost = within(f(boost.ref - t * (boost.max - boost.min)), boost);
      bytes[17] = positionByte(R.nos.boost, boost);
    }
  }
  return next;
}

/** The menu as it opens for a car with these 41 stored positions. */
function load(prep, config, bytes, metric) {
  // The menu works on the car as the sliders leave it: unique parts and race type factors come later.
  const assembled = assemble(prep, { ...config, mode: 'circuit', uniques: {}, tune: tuneFromBytes(bytes) });
  const menu = { prep, config, metric, bytes: [...bytes], R: assembled.R };
  // Loading holds every position inside the limits of the installed parts and stores it again.
  for (const key of Object.keys(prep.singles)) {
    const id = Number(key);
    if (id === 17 || bytes[id] === 100) continue;
    const range = prep.singles[id];
    const position = readPosition((bytes[id] - 100) / 100);
    menu.bytes[id] = positionByte(within(f(f(f(f(range.max) - f(range.min)) * position) + f(range.ref)), range), range);
  }
  for (const [id, position] of assembled.gearPositions) menu.bytes[10 + id] = storedByte(position);
  if (prep.singles[16]) menu.bytes[17] = positionByte(f(assembled.R.nos.boost), prep.singles[17]);
  return menu;
}

/** `bytes` are the positions of the race type as the savegame holds them. */
export function openMenu(game, config, bytes = bytesFromTune(config.tune), metric = true) {
  return load(prepare(game, config), config, bytes, metric);
}

/**
 * One press: 'L' (less), 'R' (more) or 'Z' ("Reset to default": this slider, or the whole graph).
 * Answers the same menu object if nothing moves.
 */
export function press(menu, id, bar, key) {
  if (!has(menu, id)) return menu;
  if (key === 'Z') {
    const bytes = [...menu.bytes];
    if (isGraph(id)) bytes.fill(100, AT[id], AT[id] + 9);
    else if (id === 16) bytes[16] = bytes[17] = 100;
    else bytes[id] = 100;
    return load(menu.prep, menu.config, bytes, menu.metric);
  }
  const graph = isGraph(id);
  const limit = limitsOf(menu, id, bar);
  const high = limit.high === 0 ? 1 : limit.high;
  const value = shown(menu, id, bar);
  const step = graph || id === 16
    ? f(Math.abs(f(limit.high - limit.low)) * f(0.1))
    : f(f(limit.high - limit.low) * f(1 / 30));
  let next = f(key === 'R' ? value + step : value - step);
  next = key === 'R' ? Math.min(next, high) : Math.max(next, limit.low);
  if (graph) {
    const top = (Math.trunc(limit.scaleHigh === 0 ? 1 : limit.scaleHigh) / 50 | 0) * 50 + 50;
    const bottom = Math.max(0, (Math.trunc(limit.scaleLow) / 50 | 0) * 50);
    next = key === 'R' ? Math.min(next, top) : Math.max(next, bottom);
  }
  if ((graph || id === 16) && next === value) return menu;
  return apply(menu, id, bar, toRaw(menu, id, next));
}
