// Top speed, car rating and the three result bars, rebuilt from speed2.exe. The scales of the bars
// come from the game data (chunk 0x34A32). Arithmetic runs in single precision like in the game.
import { clamp } from './build.js';
import { curveAt, effectiveDrive } from './dyno.js';

const f = Math.fround;
/** 3 mph in m/s, the speed step of the game's loops. */
const STEP = f(1.3410818576812744);
const RPM_FACTOR = f(9.549304008483887);
const AREA_100 = f(44.702728271484375);
const MPH_LIMITER = f(0.44702726602554321);
const SAMPLES = 64;
const RAW_SAMPLES = 92;

/** Linear interpolation in evenly spaced samples from 0 to max (FUN_005764d0). */
function sample(data, count, scale, x) {
  const pos = f(x * scale);
  const i = Math.trunc(pos);
  if (i < 0 || pos < 0) return data[0];
  if (i >= count - 1) return data[count - 1];
  return f(data[i] + f(f(data[i + 1] - data[i]) * f(pos - i)));
}

/** Acceleration the engine can deliver at each speed, shifting at redline minus 100 (FUN_005b5ab0). */
export function thrustCurve(R) {
  const d = effectiveDrive(R);
  const [idle, redline, max] = R.rpm;
  const raw = new Array(RAW_SAMPLES).fill(0);
  let v = 0;
  let gear = 0;
  let count = 0;
  while (count < RAW_SAMPLES) {
    const ratio = f(d.gears[gear]);
    const rpm = f(f(f(f(v * ratio) * f(d.final)) * RPM_FACTOR) / f(d.radius));
    const shiftAt = gear === d.gears.length - 1 ? max + 500 : redline - 100;
    // The sample after a shift keeps the old engine speed and already uses the next gear.
    if (!(rpm < shiftAt)) {
      gear++;
      if (gear >= d.gears.length) break;
    }
    const torque = f(curveAt(R.torque, rpm, idle, max));
    raw[count++] = f(f(f(f(torque * f(d.gears[gear])) * f(d.final)) / f(d.radius)) / f(R.mass));
    v = f(v + STEP);
  }
  if (count) raw[count - 1] = 0;
  const rawScale = f((count - 1) / v);
  const data = Array.from({ length: SAMPLES }, (_, i) => sample(raw, count, rawScale, f(f(i * v) / (SAMPLES - 1))));
  return { data, max: v, at: (x) => sample(data, SAMPLES, f((SAMPLES - 1) / v), x) };
}

const drag = (R, x) => f(f(f(x * f(R.dragK)) * x) / f(R.mass));

/** Surplus thrust summed over speed: the car rating (FUN_0059a350 stops at 100 mph). */
function area(R, curve, below = Infinity) {
  let sum = 0;
  let x = 0;
  do {
    const y = curve.at(x);
    const d = drag(R, x);
    if (y < d) break;
    sum = f(sum + f(f(y - d) * STEP));
    x = f(x + STEP);
  } while (x <= curve.max && x < below);
  return sum;
}

/** Top speed in m/s (FUN_005b5930). */
function topSpeed(R, curve) {
  let x = 0;
  while (drag(R, x) <= curve.at(x)) {
    x = f(x + STEP);
    if (!(x <= curve.max)) break;
  }
  const limit = f(f(R.limiter) * MPH_LIMITER);
  return R.limiter > 0 && limit < x ? limit : x;
}

const share = (value, [lo, hi]) => (value - lo) / (hi - lo);

function handlingScore(R, s) {
  const { tires, susp, brake, df, mass } = R;
  const split = R.trans.split;
  const parts = [
    [0.14, share(((tires.dynGrip + tires.steerResp + tires.break1 + tires.break2) * 0.25) / mass, s.grip)],
    [0.1, share((brake[1] * 0.35 + brake[0] * 0.65) / mass, s.brake)],
    [0.15, share(((susp[1][1] * susp[1][0] + susp[1][4] + susp[0][1] * susp[0][0] + susp[0][4]) * 0.25) / mass, s.springs)],
    [0.15, 1 - share(mass, s.mass)],
    [0.1, split <= 0.6 ? (split + 0.2) * 1.25 : (1 - split) * 2.5],
    [0.15, 1 - share(R.aeroZ, s.aeroZ)],
    [0.15, 1 - share(R.handling, s.handling)],
    [0.08, share(df[0], s.downF)],
    [0.08, share(df[1], s.downR)],
  ];
  return parts.reduce((sum, [weight, value]) => sum + weight * value, 0);
}

/**
 * What the game shows for a car as it stands in the garage (without race type factors).
 * scales = dataset.bars. topSpeed in m/s, bars from 0.03 to 1.
 */
export function gameResults(R, scales) {
  const curve = thrustCurve(R);
  const top = topSpeed(R, curve);
  const nos = R.nos.boost * R.nos.cap;
  const bar = (value) => clamp(value, scales.min, 1);
  return {
    rating: area(R, curve),
    topSpeed: top,
    accelBar: bar(
      share(area(R, curve, AREA_100), scales.area) * (1 - 0.18) +
      (nos / scales.nos[1]) * 0.1 +
      Math.trunc(R.typeLevels[1] + 0.5) * (1 / 3) * 0.08,
    ),
    topBar: bar(share(top, scales.top) * (1 - 0.085) + share(nos, scales.nos) * 0.085),
    handlingBar: bar(handlingScore(R, scales)),
    curve,
  };
}
