// Automatischer Setup-Optimizer: Koordinatenabstieg mit anschliessendem Simulated Annealing.
// ECU- und Turbo-Balken werden nur mit der Spiel-Mechanik (moveBar) bewegt,
// jedes Ergebnis laesst sich deshalb am Dyno im Spiel einstellen.
import { assemble, emptyTune, GEAR_IDS, moveBar, prepare, SINGLE_IDS } from './tuning.js';
import { balance, drive, evaluate, mechanicalG, midTorque, TRACKS } from './model.js';
import { gameDynoTest } from './dyno.js';

export const MAX_RENORM_NM = 3;

export function cost(prep, config, R0) {
  const { R, ranges, renormNm } = assemble(prep, config);
  // Das Spiel gleicht beim Laden eine abweichende Momentensumme aus (FUN_0059b3c0).
  // Der Optimizer soll Rundungsreste darin nicht als Gratis-Leistung ausnutzen.
  const leak = Math.max(0, Math.abs(renormNm) - MAX_RENORM_NM) * 0.4;
  return leak + raceCost(R, R0, ranges, config.mode);
}

function raceCost(R, R0, ranges, mode) {
  if (mode === 'drag') {
    const run = drive(R, R0, { length: 400 });
    const redline = R.rpm[1];
    const miss = (run.gearCount - run.gear) * 0.04 + Math.min(Math.abs(run.rpm - redline) / redline, 0.5) * 0.35;
    return run.time + miss;
  }
  const bal = balance(R, R0, ranges);
  const mech = mechanicalG(R, R0, ranges, bal);
  const lap = drive(R, R0, { segments: TRACKS[mode].segments, mech });
  if (mode === 'drift') {
    const window = Math.max(0, 45 - bal) + Math.max(0, bal - 65);
    return window * 1.2 + Math.abs(bal - 55) * 0.05 - midTorque(R) / R.mass / 12 + (R.df[1] - R0.df[1]) * 120 + lap.time * 0.12;
  }
  if (mode === 'streetx') {
    const run = drive(R, R0, { length: 3000, stopAtKmh: 160 });
    const sprint = (run.marks[160] ?? 60) - (run.marks[40] ?? 0);
    const turnIn = (R.steering - R0.steering) * 2 + (R.df[0] - R0.df[0] + R.df[1] - R0.df[1]) * 12;
    return sprint + lap.time * 0.35 + Math.abs(bal - 8) * 0.012 - turnIn;
  }
  return lap.time + Math.abs(bal) * 0.012;
}

function variables(prep) {
  const list = [];
  for (const id of SINGLE_IDS) if (prep.singles[id]) list.push({ kind: 's', id });
  for (const id of GEAR_IDS) if (prep.rules[id] && id - 10 < prep.gearCount) list.push({ kind: 's', id });
  for (const kind of ['ecu', 'turbo']) if (prep.curves[kind]) for (let i = 0; i < 9; i++) list.push({ kind, id: i });
  return list;
}

const get = (tune, v) => (v.kind === 's' ? tune.s[v.id] ?? 0 : tune[v.kind][v.id]);

function moved(prep, tune, v, value) {
  const next = Math.max(-1, Math.min(1, Math.round(value * 100) / 100));
  if (v.kind === 's') return { ...tune, s: { ...tune.s, [v.id]: next } };
  return { ...tune, [v.kind]: moveBar(prep.curves[v.kind], tune[v.kind], v.id, next, prep.game.exe.redistribute) };
}

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Startwerte, die erfahrungsgemaess in die richtige Richtung zeigen. */
function seeds(mode) {
  const bars = (list) => list;
  const high = bars([-1, -1, -0.5, 0, 0.3, 0.6, 1, 1, 1]);
  const mid = bars([-0.8, -0.3, 0.6, 1, 1, 0.6, 0, -0.5, -0.8]);
  const s = {
    circuit: { 22: 0, 21: 0 },
    url: { 9: -0.2 },
    drag: { 21: -1, 22: -1, 16: -0.3, 0: -0.3, 4: -0.6 },
    drift: { 0: 0.4, 4: 0.8, 2: -0.8, 6: 0.8, 22: -1, 8: 0.8, 18: -0.5 },
    streetx: { 9: 0.5, 8: 0.6 },
  }[mode];
  return [
    { s: {}, ecu: new Array(9).fill(0), turbo: new Array(9).fill(0) },
    { s, ecu: new Array(9).fill(0), turbo: new Array(9).fill(0) },
    { s, ecu: mode === 'drift' ? mid : high, turbo: mode === 'drift' ? mid : high },
  ];
}

export function optimize(game, config, { budgetMs = 430, seed = 20041115, now = () => performance.now() } = {}) {
  const start = now();
  const prep = prepare(game, config);
  const R0 = assemble(prep, { ...config, tune: emptyTune() }).R;
  const vars = variables(prep);
  // The driving model knows traction, the game's dyno does not. A drag tune must not look
  // slower on the dyno than the setup it started from.
  const dyno = (tune) => gameDynoTest(assemble(prep, { ...config, mode: 'circuit', tune }).R, game.exe);
  const dynoStart = config.mode === 'drag' ? dyno(config.tune) : null;
  const slower = (tune) => {
    if (!dynoStart) return 0;
    const run = dyno(tune);
    return ['t60', 't100', 'quarter'].reduce((sum, key) => sum + Math.max(0, (run[key] ?? 120) - (dynoStart[key] ?? 120)), 0);
  };
  let evals = 0;
  const score = (tune) => {
    evals++;
    return cost(prep, { ...config, tune }, R0) + 2 * slower(tune);
  };
  const startCost = score(config.tune);
  let best = config.tune;
  let bestCost = startCost;

  // Seeds ueber moveBar aufbauen, damit die Balken spielkonform bleiben.
  for (const seedTune of seeds(config.mode)) {
    let t = emptyTune();
    for (const v of vars) {
      const wanted = get(seedTune, v) ?? 0;
      if (wanted !== 0) t = moved(prep, t, v, wanted);
    }
    const c = score(t);
    if (c < bestCost) { best = t; bestCost = c; }
  }

  const left = () => budgetMs - (now() - start);
  for (const step of [0.8, 0.4, 0.2, 0.1, 0.05]) {
    for (const v of vars) {
      if (left() < budgetMs * 0.25) break;
      for (const dir of [1, -1]) {
        const cur = get(best, v);
        const t = moved(prep, best, v, cur + dir * step);
        const c = score(t);
        if (c < bestCost - 1e-6) { best = t; bestCost = c; break; }
      }
    }
  }

  const random = seededRandom(seed);
  let walker = best;
  let walkerCost = bestCost;
  while (vars.length && left() > 3) {
    const temp = Math.max(0.005, (left() / budgetMs) * 0.25);
    let t = walker;
    const count = random() < 0.7 ? 1 : 2 + Math.floor(random() * 2);
    for (let i = 0; i < count; i++) {
      const v = vars[Math.floor(random() * vars.length)];
      t = moved(prep, t, v, get(t, v) + (random() - 0.5) * (random() < 0.8 ? 0.35 : 1.6));
    }
    const c = score(t);
    if (c < walkerCost || random() < Math.exp((walkerCost - c) / temp)) { walker = t; walkerCost = c; }
    if (c < bestCost) { best = t; bestCost = c; }
  }

  // Regler ohne messbaren Einfluss auf das Ziel zurückstellen, sonst bleibt Suchrauschen stehen.
  for (const v of vars) {
    if (v.kind !== 's') continue;
    const original = config.tune.s[v.id] ?? 0;
    if ((best.s[v.id] ?? 0) === original) continue;
    const t = { ...best, s: { ...best.s, [v.id]: original } };
    const c = score(t);
    if (c <= bestCost + 1e-4 && c < startCost) { best = t; bestCost = c; }
  }

  const result = assemble(prep, { ...config, tune: best });
  return {
    tune: best, evals, ms: now() - start, startCost, bestCost, variables: vars.length,
    result: evaluate(result.R, R0, result.ranges, config.mode),
  };
}
