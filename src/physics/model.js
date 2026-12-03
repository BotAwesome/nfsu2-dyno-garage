// FAHRMODELL: Traktion, NOS, Kurven und Balance sind NICHT aus speed2.exe uebernommen,
// sondern physikalisch angenaehert. Eingangsgroessen sind die echten Spielwerte aus build.js.
import { clamp, driveType } from './build.js';
import { curveAt, dynoSummary, effectiveDrive, speedAt } from './dyno.js';

const G = 9.81;
export const DT = 0.02;

/** Referenzstrecken: [Geradenlaenge m] oder [Kurvenradius m, Winkel Grad]. */
export const TRACKS = {
  circuit: { segments: [[350], [60, 90], [150], [25, 180], [220], [90, 90], [420], [35, 90], [60], [35, 90], [130], [150, 60], [110], [45, 120]] },
  url: { segments: [[600], [120, 90], [300], [55, 100], [500], [200, 70], [250], [40, 140], [450], [90, 110], [200], [160, 80]] },
  drag: { segments: [[400]] },
  drift: { segments: [[90], [40, 120], [40], [30, 150], [60], [55, 100], [30], [25, 180], [80], [45, 90]] },
  streetx: { segments: [[110], [22, 90], [70], [18, 180], [90], [30, 90], [50], [30, 90], [120], [20, 150], [60], [40, 90]] },
};

export const MODES = ['circuit', 'url', 'drag', 'drift', 'streetx'];

export const frontWeight = (R) => Math.abs(R.xR) / (Math.abs(R.xF) + Math.abs(R.xR));

const effect = (ranges, R0value, value, range) => (range ? (value - R0value) / (range.max - range.min || 1) : 0);

/**
 * Handling-Balance von -100 (Untersteuern) bis +100 (Uebersteuern).
 * R0 ist dasselbe Auto ohne Setup; die Slider verschieben die Balance relativ dazu.
 */
export function balance(R, R0, ranges) {
  const type = driveType(R.trans.split);
  const power = dynoSummary(R).ps / R.mass;
  let b = (0.5 - frontWeight(R)) * 150 + [-14, 0, 14][type];
  b += clamp((power - 150) / 14, 0, 16) * [0, 0.5, 1][type];
  const drop = (x, a) => x.ride[a] - R.car.wheels[a * 2].ride;
  const terms = [
    [0, (x) => x.susp[0][1], -18], [4, (x) => x.susp[1][1], 18],
    [1, (x) => x.susp[0][2] + x.susp[0][3], -7], [5, (x) => x.susp[1][2] + x.susp[1][3], 7],
    [2, (x) => x.susp[0][4], -22], [6, (x) => x.susp[1][4], 22],
    [3, (x) => drop(x, 0), 7], [7, (x) => drop(x, 1), -7],
    [8, (x) => x.steering, 12],
    [21, (x) => x.df[0], 18], [22, (x) => x.df[1], -26],
    [18, (x) => x.brake[2], -14],
  ];
  for (const [id, get, weight] of terms) {
    let e = effect(ranges, get(R0), get(R), ranges[id]);
    if (id === 1 || id === 5) e /= 2;
    b += clamp(e, -1, 1) * weight;
  }
  return clamp(b, -100, 100);
}

/** Querbeschleunigung in G ohne Abtriebsanteil. */
export function mechanicalG(R, R0, ranges, bal) {
  let g = R.tires.dynGrip * 0.56;
  const drop = (R.ride[0] - R.car.wheels[0].ride + R.ride[1] - R.car.wheels[2].ride) / 2;
  g *= 1 + drop * 1.2;
  for (const [id, get] of [[0, (x) => x.susp[0][1]], [4, (x) => x.susp[1][1]], [2, (x) => x.susp[0][4]], [6, (x) => x.susp[1][4]]]) {
    g *= 1 + 0.015 * clamp(effect(ranges, get(R0), get(R), ranges[id]), -1, 1);
  }
  g *= 1 - 0.0018 * Math.abs(bal);
  return g;
}

const aeroLoad = (R, v) => 1 + (R.df[0] + R.df[1]) * 0.9 * (v / 70) ** 2;
export const lateralG = (mech, R, v = 100 / 3.6) => mech * aeroLoad(R, v);

/** Modell-Luftwiderstand: echter Spielwert dragK, plus Annahme "mehr Abtrieb kostet Tempo". */
function dragDecel(R, R0, v) {
  const k = R.dragK * Math.max(0.6, 1 + 1.6 * (R.df[0] + R.df[1] - R0.df[0] - R0.df[1]) / 0.1 * 0.1);
  return (k * v * v) / R.mass + 0.12;
}

export function shiftPoints(R) {
  const d = effectiveDrive(R);
  const [idle, redline, max] = R.rpm;
  const up = d.gears.map((g, i) => {
    if (i === d.gears.length - 1) return Infinity;
    const next = d.gears[i + 1];
    for (let n = Math.round(redline * 0.65); n < redline - 100; n += 50) {
      if (curveAt(R.torque, n, idle, max) * g < curveAt(R.torque, (n * next) / g, idle, max) * next) {
        if (curveAt(R.torque, n + 200, idle, max) * g < curveAt(R.torque, ((n + 200) * next) / g, idle, max) * next) return n;
      }
    }
    return redline - 100;
  });
  return { d, up };
}

function traction(R, accelGuess, v) {
  const type = driveType(R.trans.split);
  const mu = R.tires.dynGrip * 0.6 * aeroLoad(R, v);
  const wf = frontWeight(R);
  const height = 0.46 - (R.ride[0] - R.car.wheels[0].ride + R.ride[1] - R.car.wheels[2].ride) / 2;
  const transfer = (clamp(accelGuess, 0, 12) * height) / (Math.abs(R.xF) + Math.abs(R.xR)) / G;
  const share = type === 0 ? wf - transfer : type === 2 ? 1 - wf + transfer : 0.97;
  return mu * G * clamp(share, 0.2, 1);
}

/**
 * Zeitschritt-Simulation (dt = 0,02 s) entlang einer Strecke oder als Beschleunigungsfahrt.
 * options: { segments, length, mech, record, nos, startKmh }
 */
export function drive(R, R0, options) {
  const { d, up } = shiftPoints(R);
  const [idle, redline, max] = R.rpm;
  const launch = idle + R.trans.clutch * (redline - idle) * 0.8;
  const shiftTime = clamp(0.5 - (R.trans.eff - 2) * 0.045, 0.2, 0.5);

  let length = options.length ?? 0;
  let limit = null;
  if (options.segments) {
    const caps = [];
    for (const [a, angle] of options.segments) {
      if (angle === undefined) {
        for (let i = 0; i < a; i++) caps.push(150);
      } else {
        const aero = ((R.df[0] + R.df[1]) * 0.9) / 4900;
        const denom = 1 - options.mech * G * a * aero;
        const v = Math.sqrt((options.mech * G * a) / Math.max(0.35, denom));
        const n = Math.round((a * angle * Math.PI) / 180);
        for (let i = 0; i < n; i++) caps.push(v);
      }
    }
    length = caps.length;
    limit = Float32Array.from(caps);
    const brake = options.mech * G * (0.55 + R.brake[0] * 0.75) * (1 - Math.abs(R.brake[2] - 0.57) * 0.35);
    for (let i = length - 2; i >= 0; i--) limit[i] = Math.min(limit[i], Math.sqrt(limit[i + 1] ** 2 + 2 * brake));
  }

  let t = 0;
  let s = 0;
  let v = (options.startKmh ?? 0) / 3.6;
  let gear = 0;
  while (gear < d.gears.length - 1 && v > 0 && v >= speedAt(up[gear], d.gears[gear], d)) gear++;
  let shift = 0;
  let nosLeft = options.nos === false ? 0 : R.nos.cap;
  let spin = 0;
  let shifts = 0;
  let accel = 3;
  let rpm = idle;
  const marks = {};
  const trace = options.record ? [] : null;
  let nextSample = 0;

  while (s < length && t < 240) {
    const wheelRpm = (v * d.gears[gear] * d.final * 9.549304008483887) / d.radius;
    rpm = gear === 0 && wheelRpm < launch ? launch : Math.max(idle, wheelRpm);
    const braking = limit && v >= limit[Math.min(length - 1, s | 0)] - 0.05;
    let a = 0;
    let slipping = false;
    if (shift > 0) {
      shift -= DT;
      a = -dragDecel(R, R0, v);
    } else {
      let force = wheelRpm > max ? 0 : (curveAt(R.torque, rpm, idle, max) * d.gears[gear] * d.final) / d.radius / R.mass;
      force *= 0.9;
      if (nosLeft > 0 && !braking && gear > 0) {
        force *= 1 + R.nos.boost;
        nosLeft -= DT;
      }
      if (R.limiter && v * 2.237 >= R.limiter) force = Math.min(force, dragDecel(R, R0, v));
      const grip = traction(R, accel, v);
      if (force > grip) {
        slipping = true;
        spin += DT;
        force = grip * 0.93;
      }
      a = force - dragDecel(R, R0, v);
      if (gear < d.gears.length - 1 && wheelRpm >= up[gear]) {
        gear++;
        shift = shiftTime;
        shifts++;
      } else if (gear > 0 && (v * d.gears[gear - 1] * d.final * 9.549304008483887) / d.radius < up[gear - 1] * 0.82) {
        gear--;
        shift = shiftTime * 0.4;
        shifts++;
      }
    }
    accel = a;
    let nextV = Math.max(0, v + a * DT);
    if (limit) nextV = Math.min(nextV, limit[Math.min(length - 1, s | 0)]);
    const step = ((v + nextV) / 2) * DT;
    for (const kmh of [40, 100, 160, 200]) {
      if (marks[kmh] === undefined && nextV * 3.6 >= kmh) marks[kmh] = t + DT * clamp((kmh / 3.6 - v) / (nextV - v || 1), 0, 1);
    }
    if (s + step >= length) {
      t += (DT * (length - s)) / (step || 1);
      s = length;
      v = nextV;
      break;
    }
    s += step;
    v = nextV;
    t += DT;
    if (trace && t >= nextSample) {
      trace.push({ t: Math.round(t * 100) / 100, s: Math.round(s), kmh: Math.round(v * 36) / 10, rpm: Math.round(rpm), gear: gear + 1, spin: slipping ? 1 : 0 });
      nextSample += 0.1;
    }
    if (options.stopAtKmh && v * 3.6 >= options.stopAtKmh) break;
  }
  return {
    time: s >= length || options.stopAtKmh ? t : Infinity, endKmh: v * 3.6, spin, shifts, marks, trace,
    gear: gear + 1, gearCount: d.gears.length, rpm: (v * d.gears[gear] * d.final * 9.549304008483887) / d.radius,
  };
}

export function topSpeed(R, R0) {
  const d = effectiveDrive(R);
  const [idle, , max] = R.rpm;
  let best = 0;
  for (let v = 10; v < 160; v += 0.25) {
    const ok = d.gears.some((g) => {
      const rpm = (v * g * d.final * 9.549304008483887) / d.radius;
      return rpm <= max && (curveAt(R.torque, rpm, idle, max) * g * d.final * 0.9) / d.radius / R.mass >= dragDecel(R, R0, v);
    });
    if (ok) best = v;
  }
  const kmh = best * 3.6;
  return R.limiter ? Math.min(kmh, R.limiter * 1.609344) : kmh;
}

/** Mittleres Drehmoment im mittleren Drehzahlbereich (Stuetzpunkte 3 bis 6). */
export const midTorque = (R) => ((R.torque[2] + R.torque[3] + R.torque[4] + R.torque[5]) / 4) * 1000;

export function evaluate(R, R0, ranges, mode, { record = false } = {}) {
  const bal = balance(R, R0, ranges);
  const mech = mechanicalG(R, R0, ranges, bal);
  const track = drive(R, R0, { segments: TRACKS[mode].segments, mech, record });
  const quarter = mode === 'drag' ? track : drive(R, R0, { length: 400 });
  return { bal, mech, track, quarter, latG: lateralG(mech, R) };
}

export function telemetry(R, R0, ranges, mode) {
  const base = evaluate(R, R0, ranges, mode, { record: true });
  const sprint = drive(R, R0, { length: 6000, stopAtKmh: 200 });
  return {
    ...base,
    t100: sprint.marks[100] ?? null,
    t200: sprint.marks[200] ?? null,
    t40160: sprint.marks[160] !== undefined ? sprint.marks[160] - sprint.marks[40] : null,
    vmax: topSpeed(R, R0),
    driftScore: driftScore(R, base),
  };
}

export function driftScore(R, result) {
  const angle = Math.max(0, 1 - Math.abs(result.bal - 55) / 55);
  return Math.round(angle * (midTorque(R) / R.mass / 25) * 100 + Math.min(result.track.spin, 20) * 25);
}
