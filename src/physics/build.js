// Nachbau der Fahrzeug-Aufbereitung aus speed2.exe. Die Funktionsadressen stehen an jeder Stufe.
// Einheiten wie im Spiel: Drehmoment in kNm, Masse in t, Geschwindigkeit in m/s.

export const TYPES = ['weight', 'drivetrain', 'nos', 'engine', 'turbo', 'suspension', 'brakes', 'ecu', 'tires', 'aero'];
export const UNIQUES = ['engine', 'turbo', 'ecu', 'drivetrain', 'weight', 'nos', 'brakes', 'tires'];

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const addInto = (target, add, f) => { for (let i = 0; i < target.length; i++) target[i] += add[i] * f; };

/** Kauft alle Teile der Stufen 1..level eines Pakets (FUN_005a64a0 / FUN_005a6320). */
export function installedParts(dataset, levels) {
  const owned = new Set();
  levels.forEach((level, type) => {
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

/** The parts of one package type, across all its levels. */
export const typeParts = (dataset, type) => [...new Set(dataset.packages.filter((p) => p.type === type).flatMap((p) => p.parts.map((part) => part.id)))];

/** Installs or removes one part; installing also removes the parts it replaces. */
export function togglePart(dataset, owned, id, on) {
  const next = new Set(owned);
  if (!on) next.delete(id);
  else {
    const part = dataset.packages.flatMap((p) => p.parts).find((p) => p.id === id);
    part?.removes.forEach((other) => next.delete(other));
    next.add(id);
  }
  return [...next].sort((a, b) => a - b);
}

/** Replaces the parts of one package type by the packages up to `level`; other parts stay. */
export function withPackage(dataset, owned, type, level) {
  const own = new Set(typeParts(dataset, type));
  const levels = new Array(10).fill(0).map((_, i) => (i === type ? level : 0));
  return [...new Set([...[...owned].filter((id) => !own.has(id)), ...installedParts(dataset, levels)])].sort((a, b) => a - b);
}

/** Package levels shown for a list of installed parts (the nearest whole level). */
export const levelsOf = (dataset, parts) => {
  const owned = new Set(parts);
  return CHANNELS.map((n, type) => Math.round(fractions(dataset, owned, type, n).f * 3));
};

/** Anteil je Wirkkanal und Paketstufe 0..3 (FUN_005a6580). */
function fractions(dataset, owned, type, channels) {
  const out = new Array(channels).fill(0);
  for (const pack of dataset.packages) {
    if (pack.type !== type) continue;
    for (const part of pack.parts) {
      if (owned.has(part.id)) for (let k = 0; k < channels; k++) out[k] += part.weights[k];
    }
  }
  const c = out.map((v) => clamp(v, 0, 1));
  return { c, f: c.reduce((a, b) => a + b, 0) / channels };
}

const CHANNELS = [1, 3, 1, 1, 1, 3, 1, 1, 1, 2];

/** Baut die Laufzeitdaten ohne Unique-Boni und ohne Rennmodus (FUN_005ac4f0). */
const f = Math.fround;

/** Torque curves are summed in single precision, as the game does: the menu rounds on exact halves. */
function addCurve(target, source, share) {
  source.forEach((v, i) => { target[i] = f(target[i] + f(f(v) * f(share))); });
}

export function buildBase(car, dataset, levels, parts) {
  // A car taken from a savegame brings its exact parts; otherwise whole packages are installed.
  const owned = parts ? new Set(parts) : installedParts(dataset, levels);
  const fr = CHANNELS.map((n, type) => fractions(dataset, owned, type, n));
  const typeLevels = fr.map((x) => x.f * 3);
  const w = car.wheels;
  const R = {
    car, owned, typeLevels,
    mass: car.mass, handling: car.handling, aeroX: car.aero[0], aeroZ: car.aero[2],
    radiusF: w[0].radius, radiusR: w[2].radius, xF: w[0].x, xR: w[2].x,
    ride: [w[0].ride, w[2].ride],
    tires: { ...car.tires },
    susp: [[...car.susp[0]], [...car.susp[1]]],
    steering: car.steering,
    trans: { ...car.trans, gears: [...car.trans.gears] },
    rpm: [...car.rpm],
    torque: car.torque.map(Math.fround), turbo: car.turbo.map(Math.fround), spool: [...car.spool],
    dragK: car.dragK, df: [...car.downforce], brake: [...car.brake], limiter: car.limiter,
    nos: { ...car.nos },
    engineRefresh: car.engineRefresh,
  };

  // 0 Gewicht (FUN_005a6b50)
  if (fr[0].f) {
    R.aeroX += car.wr[1] * fr[0].f;
    R.handling = lerp(R.handling, car.wr[2], fr[0].f);
    R.mass *= lerp(1, car.wr[0], fr[0].f);
  }
  // 1 Getriebe (FUN_005a6bd0)
  if (fr[1].f) {
    const [c0, c1, c2] = fr[1].c;
    const level = Math.floor(c2 * 3 + 0.5);
    const eff = R.trans.eff;
    const burnout = R.trans.burnout;
    if (level >= 1 && level <= 3) {
      const t = car.transLv[level - 1];
      R.trans = { ...t, gears: [...t.gears] };
    }
    R.trans.eff = lerp(eff, car.transLv[2].eff, c0);
    R.trans.burnout = lerp(burnout, car.transLv[2].burnout, c0);
    R.engineRefresh += car.engTop.refresh * c1;
  }
  // 2 NOS
  if (fr[2].f) {
    R.nos.cap = lerp(R.nos.cap, car.nosTop.cap, fr[2].f);
    R.nos.boost = car.nosTop.boost;
  }
  // 3 Motor (FUN_005a6d00)
  if (fr[3].f) {
    addCurve(R.torque, car.engTop.torque, fr[3].f);
    addInto(R.spool, car.engTop.extra, fr[3].f);
  }
  // 4 Turbo (FUN_005a6e30): die Turbokurve wird immer auf den Motor addiert
  for (let i = 0; i < 9; i++) {
    R.turbo[i] = f(f(f(f(car.turboTop[i]) - R.turbo[i]) * f(fr[4].f)) + R.turbo[i]);
    R.torque[i] = f(R.torque[i] + R.turbo[i]);
  }
  // 5 Fahrwerk (FUN_005a6fa0)
  if (fr[5].f) {
    const [c0, c1, c2] = fr[5].c;
    for (let a = 0; a < 2; a++) {
      for (let k = 0; k < 8; k++) R.susp[a][k] = lerp(R.susp[a][k], car.suspTop[a][k], k === 4 ? c1 : c0);
      R.ride[a] += car.rideReduce[a] * c0;
    }
    R.aeroZ -= car.handlingBuffer * c0;
    R.steering = lerp(R.steering, car.steeringTop, c2);
  }
  // 6 Bremsen (FUN_005a7140)
  if (fr[6].f) R.brake = R.brake.map((v, i) => lerp(v, car.brakeTop[i], fr[6].f));
  // 7 ECU (FUN_005a71c0)
  if (fr[7].f) {
    const level = Math.floor(typeLevels[7] + 0.5);
    if (level >= 1 && level <= 3) addInto(R.rpm, car.rpmLv[level - 1], 1);
    addCurve(R.torque, car.ecuTop.torque, fr[7].f);
    addInto(R.spool, car.ecuTop.extra, fr[7].f);
  }
  if ([45, 46, 51].some((id) => owned.has(id))) R.limiter = 0;
  // 8 Reifen (FUN_005a7360)
  if (fr[8].f) for (const key of Object.keys(R.tires)) R.tires[key] = lerp(R.tires[key], car.tiresTop[key], fr[8].f);
  // 9 Aero (FUN_005a74a0)
  if (fr[9].f) {
    const k = [fr[9].c[0], fr[9].c[1], fr[9].f];
    R.df = R.df.map((v, i) => v + (car.aeroBase[i] + car.aeroTop[i]) * k[i]);
  }
  return R;
}

export function cloneRuntime(R) {
  return {
    ...R,
    ride: [...R.ride], tires: { ...R.tires }, susp: [[...R.susp[0]], [...R.susp[1]]],
    trans: { ...R.trans, gears: [...R.trans.gears] }, rpm: [...R.rpm], torque: [...R.torque],
    turbo: [...R.turbo], spool: [...R.spool], df: [...R.df], brake: [...R.brake], nos: { ...R.nos },
  };
}

/** Unique-Boni (FUN_005997e0), im Spiel nach dem Dyno-Tuning addiert. */
export function applyUniques(R, uniques) {
  const u = R.car.unique;
  if (uniques.weight) R.mass *= 1 - u.weight;
  if (uniques.drivetrain) R.trans.split = u.split;
  if (uniques.nos) R.nos.boost += u.nosBoost;
  if (uniques.brakes) R.brake[0] += u.brake;
  if (uniques.tires) {
    R.tires.dynGrip += u.tires[0];
    R.tires.break1 += u.tires[1];
    R.tires.steerResp += u.tires[2];
    R.tires.break2 += u.tires[3];
  }
  if (uniques.engine) addCurve(R.torque, u.engine, 1);
  if (uniques.ecu) addCurve(R.torque, u.ecu, 1);
  if (uniques.turbo) {
    addCurve(R.torque, u.turbo, 1);
    addCurve(R.turbo, u.turbo, 1);
  }
  return R;
}

/**
 * While a slider is set the game takes the unique torque bonuses off and adds them again
 * (FUN_00599d90 / FUN_005997e0). In single precision that can change the last digit.
 */
export function reseatUniques(R, uniques) {
  const u = R.car.unique;
  const bonus = (name, i) => (uniques[name] ? Math.fround(u[name][i]) : 0);
  for (let i = 0; i < 9; i++) {
    const [engine, ecu, turbo] = [bonus('engine', i), bonus('ecu', i), bonus('turbo', i)];
    // The menu reads the car many times between two presses, so the value has settled.
    for (let k = 0; k < 4; k++) {
      const on = f(f(f(R.torque[i] + engine) + ecu) + turbo);
      R.torque[i] = f(f(f(on - engine) - ecu) - turbo);
      R.turbo[i] = f(f(R.turbo[i] + turbo) - turbo);
    }
  }
  // The drivetrain bonus stays on: nothing takes the torque split back.
  if (uniques.drivetrain) R.trans.split = u.split;
}

/** Antriebsart wie im Spiel aus der Momentenverteilung (FUN_005a7750). */
export const driveType = (split) => (split > 0.8 ? 2 : split >= 0.2 ? 1 : 0);
export const DRIVE_NAMES = ['FWD', 'AWD', 'RWD'];

/** Versteckte Faktoren der Rennmodi Drag, Drift und Street X (FUN_005a7530). */
export function applyMode(R, mode, exe) {
  const table = exe.modes[mode];
  if (!table) return R;
  const t = table[driveType(R.trans.split)];
  const frac = (type) => R.typeLevels[type] / 3;
  const m = (lo, type) => lerp(t[lo], t[lo + 11], frac(type));
  R.df[0] *= m(2, 9);
  R.df[1] *= m(3, 9);
  R.handling *= m(4, 0);
  R.mass *= m(5, 0);
  R.aeroZ = Math.max(0, R.aeroZ - m(6, 5));
  R.tires.dynGrip *= m(7, 8);
  R.tires.break1 *= m(8, 8);
  R.tires.steerResp *= m(9, 8);
  R.tires.break2 *= m(10, 8);
  R.brake[2] = clamp(R.brake[2] + m(0, 6), 0, 1);
  R.trans.split += m(1, 1);
  if (mode !== 'drag') R.nos.cap = 0;
  return R;
}
