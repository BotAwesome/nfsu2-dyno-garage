// Compares the web rebuild with the game's own code for every car and several upgrade sets.
// Writes tools/headless/data/report.json and prints a short summary. Exit code 1 on mismatches.
import { writeFileSync } from 'node:fs';
import { analyze } from '../../src/analyze.js';
import { defaultConfig } from '../../src/state.js';
import { gameResults } from '../../src/physics/results.js';
import { data, request, runGame } from './oracle.mjs';

const only = (type) => new Array(10).fill(0).map((_, i) => (i === type ? 3 : 0));
const SETS = {
  stock: new Array(10).fill(0),
  level1: new Array(10).fill(1),
  level2: new Array(10).fill(2),
  level3: new Array(10).fill(3),
  weight: only(0), drivetrain: only(1), engine: only(3), turbo: only(4), suspension: only(5), ecu: only(7), tires: only(8),
};
// Allowed difference: one simulation step for times, rounding noise for the rest.
const LIMITS = { t60: 0.02, t100: 0.03, quarter: 0.02, quarterKmh: 0.3, mass: 0.001, torque: 0.0005, vmaxKmh: 0.01, rating: 0.01, thrust: 0.0005, accelBar: 0.0005, topBar: 0.0005, handlingBar: 0.0005 };

const cases = [];
for (const car of data.installed.cars) {
  for (const [set, levels] of Object.entries(SETS)) {
    cases.push({ car: car.id, set, levels, request: request(car.id, levels) });
  }
}
const results = runGame(cases.map((c) => c.request));

const rows = cases.map((c, i) => {
  const game = results[i];
  if (game.error) return { car: c.car, set: c.set, error: game.error };
  const a = analyze(data, { ...defaultConfig(c.car), dataset: 'installed', levels: c.levels });
  const R = a.garage;
  const shown = gameResults(R, data.installed.bars);
  const diff = {
    t60: a.game.t60 - game.t60,
    t100: a.game.t100 - game.t100,
    quarter: a.game.quarter - game.quarter,
    quarterKmh: a.game.quarterKmh - game.quarterSpeed * 3.6,
    mass: R.mass - game.mass,
    torque: Math.max(...R.torque.map((nm, k) => Math.abs(nm - game.torque[k]))),
    vmaxKmh: shown.topSpeed * 3.6 - game.topSpeedKmh,
    rating: shown.rating - game.area,
    thrust: Math.max(...shown.curve.data.map((y, k) => Math.abs(y - game.object[0x45c / 4 + k]))),
    accelBar: shown.accelBar - game.accelBar,
    topBar: shown.topBar - game.topBar,
    handlingBar: shown.handlingBar - game.handlingBar,
  };
  return { car: c.car, set: c.set, game: { t60: game.t60, t100: game.t100, topKmh: game.topSpeedKmh, accelBar: game.accelBar, topBar: game.topBar, handlingBar: game.handlingBar }, diff };
});

const summary = {};
for (const key of Object.keys(LIMITS)) {
  const bad = rows.filter((r) => r.diff && !(Math.abs(r.diff[key]) <= LIMITS[key]));
  const worst = bad.sort((x, y) => Math.abs(y.diff[key]) - Math.abs(x.diff[key]))[0];
  summary[key] = { matching: rows.filter((r) => r.diff).length - bad.length, of: rows.filter((r) => r.diff).length, worst: worst ? `${worst.car} ${worst.set}: ${worst.diff[key].toFixed(4)}` : null };
}
const errors = rows.filter((r) => r.error);
writeFileSync(new URL('./data/report.json', import.meta.url), JSON.stringify({ summary, rows }, null, 1));
console.log(`${rows.length} cases, ${errors.length} errors`);
console.table(summary);
process.exitCode = errors.length || Object.values(summary).some((s) => s.matching < s.of) ? 1 : 0;
