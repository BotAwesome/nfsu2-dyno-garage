// Drehmomentkurve, Leistung, Schaltpunkte und der Testlauf des Spiel-Dynos (FUN_005b06a0).
import { clamp } from './build.js';

export const KW_PER_NM_RPM = Math.PI / 30 / 1000;
export const PS_PER_KW = 1.35962;
export const HP_PER_KW = 1.3410818576812744;
export const MPH = 2.236999988555908;

/** 9 Stuetzpunkte gleichmaessig von Leerlauf bis Maximaldrehzahl, linear interpoliert (FUN_005764d0). */
export function curveAt(curve, rpm, idle, max) {
  const x = ((rpm - idle) * 8) / (max - idle);
  if (x <= 0) return curve[0];
  if (x >= 8) return curve[8];
  const i = Math.floor(x);
  return curve[i] + (curve[i + 1] - curve[i]) * (x - i);
}

export const nodeRpm = (rpm, i) => rpm[0] + ((rpm[2] - rpm[0]) * i) / 8;

/** Spitzenleistung in kW, abgetastet in 50er Schritten wie FUN_005ac980. */
export function peakKw(curve, idle, max) {
  let kw = 0;
  let at = idle;
  for (let n = idle; n < max; n += 50) {
    const p = curveAt(curve, n, idle, max) * 1000 * n * KW_PER_NM_RPM;
    if (p > kw) { kw = p; at = n; }
  }
  return { kw, rpm: at };
}

export function dynoSummary(R) {
  const [idle, , max] = R.rpm;
  let nm = 0;
  let nmRpm = idle;
  let kw = 0;
  let kwRpm = idle;
  // Sampled in 50 rpm steps from idle to maximum, like the game's results screen.
  for (let n = idle; n < max; n += 50) {
    const t = curveAt(R.torque, n, idle, max) * 1000;
    const p = t * n * KW_PER_NM_RPM;
    if (t > nm) { nm = t; nmRpm = n; }
    if (p > kw) { kw = p; kwRpm = n; }
  }
  return { nm, nmRpm, kw, kwRpm, ps: kw * PS_PER_KW, hp: kw * HP_PER_KW };
}

export function effectiveDrive(R) {
  const s = R.trans.split;
  const radius = (1 - s) * R.radiusF + s * R.radiusR;
  const final = s * R.trans.final2 + (1 - s) * R.trans.final;
  const gears = R.trans.gears.filter((g) => g !== 0);
  return { radius, final, gears };
}

export const speedAt = (rpm, gear, d) => (rpm * d.radius) / (gear * d.final * 9.549304008483887);

/** Testlauf des Spiel-Dynos: 1/60-s-Schritte, ohne Traktionsgrenze, Schalten bei Redline minus 200. */
export function gameDynoTest(R, exe) {
  const d = effectiveDrive(R);
  const [idle, redline, max] = R.rpm;
  // The game keeps step width and clutch in single precision. That matters: 40 additions of
  // 1.5 × dt stay just below 1, so every shift takes one step more than on paper.
  const dt = Math.fround(1 / 60);
  // FUN_005ac7d0 liefert Redline - 100 je Gang (letzter Gang: nie), der Testlauf zieht weitere 100 ab.
  const shiftAt = d.gears.map((_, i) => (i === d.gears.length - 1 ? max + 500 : redline - 100) + exe.shiftOffset);
  let gear = 0;
  let clutch = 1;
  let disengaging = true;
  let shifting = false;
  let v = 0;
  let t = 0;
  let s = 0;
  let t60 = null;
  let t100 = null;
  let tq = null;
  let vq = null;
  for (let n = 0; n < 60 * 120 && (t60 === null || t100 === null || tq === null); n++) {
    const inv = 1 / d.radius;
    const rpm = inv * v * d.gears[gear] * d.final * exe.rpmFactor;
    let a = 0;
    if (shifting || rpm < shiftAt[gear]) {
      shifting = false;
      a = (curveAt(R.torque, rpm, idle, max) * d.gears[gear] * d.final * inv) / R.mass;
    } else {
      // As in FUN_005b06a0: a clutch step has no thrust, and the step after it drives with full
      // torque again. So during a shift every second step still pushes in the old gear.
      shifting = true;
      clutch = Math.fround(clutch + Math.fround(dt * (disengaging ? exe.clutchOut : exe.clutchIn)));
      if (clutch <= 0) {
        clutch = 0;
        disengaging = false;
      } else if (clutch >= 1) {
        shifting = false;
        gear = Math.min(gear + 1, d.gears.length - 1);
        clutch = 1;
        disengaging = true;
      }
    }
    t += dt;
    const dv = (a - (v * R.dragK * v) / R.mass) * dt;
    s += (0.5 * dv + v) * dt;
    v += dv;
    if (t60 === null && v * exe.mph >= 60) t60 = t * (exe.cal60[R.car.index] || 1);
    if (t100 === null && v * exe.mph >= 100) t100 = t * (exe.cal100[R.car.index] || 1);
    if (tq === null && s >= exe.quarterMile) { tq = t; vq = v; }
  }
  return { t60, t100, quarter: tq, quarterKmh: vq === null ? null : vq * 3.6 };
}

export function dynoCurve(R) {
  const [idle, redline, max] = R.rpm;
  const rows = [];
  const points = new Set([idle, redline]);
  for (let i = 0; i < 9; i++) points.add(Math.round(nodeRpm(R.rpm, i)));
  for (let n = Math.ceil(idle / 250) * 250; n < max; n += 250) points.add(n);
  for (const n of [...points].sort((a, b) => a - b)) {
    if (n > max) continue;
    const nm = curveAt(R.torque, n, idle, max) * 1000;
    rows.push({ rpm: n, nm: clamp(nm, 0, 5000), kw: nm * n * KW_PER_NM_RPM });
  }
  return rows;
}
