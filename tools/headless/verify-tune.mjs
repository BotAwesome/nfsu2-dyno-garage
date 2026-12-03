// Random tuning setups (sliders, ECU/turbo bars, unique parts) against the game's own code.
// usage: node verify-tune.mjs [cases] [--only=singles|bars|uniques]
import { analyze } from '../../src/analyze.js';
import { defaultConfig } from '../../src/state.js';
import { UNIQUES, TYPES } from '../../src/physics/build.js';
import { tuneFromBytes } from '../../src/save/tune.js';
import { gameResults } from '../../src/physics/results.js';
import { data, request, runGame } from './oracle.mjs';

const count = Number(process.argv[2] ?? 300);
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
let seed = 20261203;
const random = () => ((seed = (Math.imul(seed, 48271) >>> 0) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(random() * list.length)];

const cases = [];
for (let n = 0; n < count; n++) {
  const car = pick(data.installed.cars);
  const levels = new Array(10).fill(0).map(() => (random() < 0.7 ? 3 : Math.floor(random() * 4)));
  const bytes = new Array(41).fill(100);
  if (!only || only === 'singles') for (let i = 0; i < 23; i++) if (i !== 17 && random() < 0.5) bytes[i] = Math.floor(random() * 201);
  if (!only || only === 'bars') for (let i = 23; i < 41; i++) if (random() < 0.3) bytes[i] = 60 + Math.floor(random() * 81);
  const uniques = {};
  if (!only || only === 'uniques') for (const name of UNIQUES) if (random() < 0.3) uniques[name] = true;
  const flags = TYPES.map((type) => (uniques[type] ? 1 : 0));
  cases.push({ car: car.id, levels, bytes, uniques, request: { ...request(car.id, levels), uniques: flags, sliders: bytes } });
}
const results = runGame(cases.map((c) => c.request));

const LIMITS = { torque: 0.0006, gears: 0.002, final: 0.002, mass: 0.001, split: 0.001, rpm: 1, t60: 0.02, t100: 0.04, quarter: 0.02, vmaxKmh: 0.01, rating: 0.05, accelBar: 0.001, topBar: 0.001, handlingBar: 0.001 };
const bad = Object.fromEntries(Object.keys(LIMITS).map((k) => [k, []]));
cases.forEach((c, i) => {
  const game = results[i];
  if (game.error) throw new Error(`${c.car}: ${game.error}`);
  const a = analyze(data, { ...defaultConfig(c.car), dataset: 'installed', levels: c.levels, uniques: c.uniques, tune: tuneFromBytes(c.bytes) });
  const R = a.garage;
  const f = (byte) => game.object[byte / 4];
  const shown = gameResults(R, data.installed.bars);
  const diff = {
    torque: Math.max(...R.torque.map((v, k) => Math.abs(v - game.torque[k]))),
    gears: Math.max(...R.trans.gears.slice(0, 6).map((v, k) => Math.abs(v - game.gears[k]))),
    final: Math.max(Math.abs(R.trans.final - f(0x1e8)), Math.abs(R.trans.final2 - f(0x1ec))),
    mass: Math.abs(R.mass - game.mass),
    split: Math.abs(R.trans.split - f(0x1f0)),
    rpm: Math.max(...R.rpm.map((v, k) => Math.abs(v - game.rpm[k]))),
    t60: Math.abs(a.game.t60 - game.t60),
    t100: Math.abs(a.game.t100 - game.t100),
    quarter: Math.abs(a.game.quarter - game.quarter),
    vmaxKmh: Math.abs(shown.topSpeed * 3.6 - game.topSpeedKmh),
    rating: Math.abs(shown.rating - game.area),
    accelBar: Math.abs(shown.accelBar - game.accelBar),
    topBar: Math.abs(shown.topBar - game.topBar),
    handlingBar: Math.abs(shown.handlingBar - game.handlingBar),
  };
  for (const key of Object.keys(LIMITS)) if (!(diff[key] <= LIMITS[key])) bad[key].push({ i, car: c.car, d: +diff[key].toFixed(5) });
});
console.log(`${cases.length} random setups`);
console.table(Object.fromEntries(Object.entries(bad).map(([k, list]) => {
  const worst = list.sort((a, b) => b.d - a.d)[0];
  return [k, { matching: cases.length - list.length, worst: worst ? `#${worst.i} ${worst.car}: ${worst.d}` : '' }];
})));
const first = Object.values(bad).flat().sort((a, b) => a.i - b.i)[0];
if (first && process.argv.includes('--show')) {
  const c = cases[first.i];
  const g = results[first.i];
  const R = analyze(data, { ...defaultConfig(c.car), dataset: 'installed', levels: c.levels, uniques: c.uniques, tune: tuneFromBytes(c.bytes) }).garage;
  console.log(JSON.stringify({ car: c.car, levels: c.levels, uniques: c.uniques, sliders: c.bytes.map((b, i) => [i, b]).filter(([, b]) => b !== 100) }));
  console.log('torque game', g.torque.map((v) => +v.toFixed(5)).join(' '));
  console.log('torque web ', R.torque.map((v) => +v.toFixed(5)).join(' '));
  console.log('gears game', g.gears.map((v) => +v.toFixed(4)).join(' '), 'final', g.object[0x1e8 / 4]);
  console.log('gears web ', R.trans.gears.map((v) => +v.toFixed(4)).join(' '), 'final', R.trans.final);
}
process.exitCode = first ? 1 : 0;
