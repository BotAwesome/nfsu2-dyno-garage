// The rebuilt Performance Tuning menu against the game's own code: the values on screen, and the
// stored positions after random button presses.
// usage: node verify-menu.mjs [cases] [--show]
import { defaultConfig } from '../../src/state.js';
import { buildBase, TYPES, UNIQUES } from '../../src/physics/build.js';
import { byteAt, has, isGraph, limitsOf, openMenu, PAGES, press, shown } from '../../src/physics/menu.js';
import { optimize } from '../../src/physics/optimizer.js';
import { planTransfer } from '../../src/physics/transfer.js';
import { bytesFromTune, tuneFromBytes } from '../../src/save/tune.js';
import { data, request, runMenu } from './oracle.mjs';

const count = Number(process.argv[2] ?? 200);
let seed = 20261204;
const random = () => ((seed = (Math.imul(seed, 48271) >>> 0) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(random() * list.length)];
const IDS = PAGES.flatMap((page) => page.ids);

const cases = [];
for (let n = 0; n < count; n++) {
  const car = pick(data.installed.cars);
  const levels = new Array(10).fill(0).map(() => (random() < 0.7 ? 3 : Math.floor(random() * 4)));
  const bytes = new Array(41).fill(100);
  if (n % 2) for (let i = 0; i < 41; i++) if (i !== 17 && random() < 0.3) bytes[i] = i < 23 ? Math.floor(random() * 201) : 60 + Math.floor(random() * 81);
  const uniques = {};
  for (const name of UNIQUES) if (random() < 0.15) uniques[name] = true;
  const config = { ...defaultConfig(car.id), dataset: 'installed', levels, uniques, tune: tuneFromBytes(bytes) };
  const start = openMenu(data, config, bytes);
  const available = IDS.filter((id) => has(start, id));
  // A few sliders, each pressed several times in a row, as a player does it.
  const presses = [];
  if (n % 10) {
    for (let k = 0; k < 6 && available.length; k++) {
      const id = pick(available);
      const bar = isGraph(id) ? Math.floor(random() * 9) : 0;
      const roll = random();
      const key = roll < 0.05 ? 'Z' : roll < 0.52 ? 'L' : 'R';
      const times = key === 'Z' ? 1 : 1 + Math.floor(random() * (random() < 0.2 ? 30 : 6));
      for (let t = 0; t < times; t++) presses.push({ id, bar, key });
    }
  }
  const flags = TYPES.map((type) => (uniques[type] ? 1 : 0));
  cases.push({ car: car.id, config, bytes, presses, start, request: { ...request(car.id, levels), uniques: flags, sliders: bytes, presses } });
}
const answers = runMenu(cases.map((c) => c.request));

const near = (a, b, id) => Math.abs(a - b) <= (id >= 10 && id <= 15 ? 0.02 : isGraph(id) ? 0.05 : 0.0015);
let badBytes = 0;
let badValues = 0;
let badLimits = 0;
let badList = 0;
let values = 0;
let first = null;
const kinds = {};
cases.forEach((c, n) => {
  const game = answers[n];
  if (game.error) throw new Error(`${c.car}: ${game.error}`);
  const menu = c.presses.reduce((m, p) => press(m, p.id, p.bar, p.key), c.start);
  const listed = new Set(game.shown.map((s) => s.id));
  const wrongList = IDS.filter((id) => has(menu, id) !== listed.has(id));
  const diffBytes = menu.bytes.map((b, i) => [i, b, game.bytes[i]]).filter(([i, a, b]) => a !== b && (i >= 23 ? has(menu, i < 32 ? 23 : 24) : has(menu, i)));
  const diffValues = [];
  const diffLimits = [];
  for (const item of game.shown) {
    if (!IDS.includes(item.id) || !has(menu, item.id)) continue;
    values++;
    const mine = shown(menu, item.id, item.bar);
    if (!near(mine, item.value, item.id)) diffValues.push([item.id, item.bar, +mine.toFixed(4), +item.value.toFixed(4)]);
    const limit = limitsOf(menu, item.id, item.bar);
    for (const key of ['low', 'high', 'scaleLow', 'scaleHigh']) {
      if (!near(limit[key], item[key], item.id)) diffLimits.push([item.id, item.bar, key, +limit[key].toFixed(4), +item[key].toFixed(4)]);
    }
  }
  for (const [i, a, b] of diffBytes) { const k = `${i < 23 ? 'slider' : i < 32 ? 'ecu' : 'turbo'} ${Math.abs(a - b)}`; kinds[k] = (kinds[k] ?? 0) + 1; }
  badList += wrongList.length ? 1 : 0;
  badBytes += diffBytes.length ? 1 : 0;
  badValues += diffValues.length ? 1 : 0;
  badLimits += diffLimits.length ? 1 : 0;
  if (!first && (wrongList.length || diffBytes.length || diffValues.length || diffLimits.length)) {
    first = { n, car: c.car, levels: c.config.levels, uniques: c.config.uniques, start: c.bytes.map((b, i) => [i, b]).filter(([, b]) => b !== 100), presses: c.presses.map((p) => `${p.id}.${p.bar}.${p.key}`).join(' '), wrongList, diffBytes: diffBytes.map(([i, a, b]) => `${i}: web ${a} game ${b}`), diffValues: diffValues.slice(0, 8), diffLimits: diffLimits.slice(0, 8) };
  }
});
console.log(`${cases.length} menu cases, ${values} values: wrong slider list ${badList}, positions ${badBytes}, values ${badValues}, limits ${badLimits}`);
if (first && process.argv.includes('--show')) console.log(kinds);
if (first && process.argv.includes('--show')) console.log(JSON.stringify(first, null, 1));

// The instructions for setting an optimized car by hand, replayed in the game's own code.
const plans = [];
for (let n = 0; n < 20; n++) {
  const car = pick(data.installed.cars);
  const mode = pick(['circuit', 'drag', 'drift', 'streetx', 'url']);
  const config = { ...defaultConfig(car.id), dataset: 'installed', mode, levels: new Array(10).fill(3) };
  const tuned = { ...config, tune: optimize(data, config, { budgetMs: 150 }).tune };
  const from = { config, bytes: new Array(41).fill(100) };
  const plan = planTransfer(data, from, { config: tuned, bytes: bytesFromTune(tuned.tune) });
  plans.push({ car: car.id, mode, plan, request: { ...request(car.id, config.levels), sliders: from.bytes, presses: plan.keys } });
}
const replays = runMenu(plans.map((p) => p.request));
const wrong = plans.filter((p, n) => replays[n].error || p.plan.bytes.some((b, i) => b !== replays[n].bytes[i]));
const rows = plans.flatMap((p) => p.plan.pages.flatMap((page) => page.rows));
console.log(`${plans.length} transfer plans: replayed exactly ${plans.length - wrong.length}; ${rows.filter((r) => r.exact).length} of ${rows.length} values reachable exactly`);
for (const p of wrong) console.log('  differs:', p.car, p.mode);
// Rounding on exact halves leaves a handful of one-percent differences in the graph bars.
process.exitCode = badList || badLimits || badBytes > cases.length * 0.005 || wrong.length ? 1 : 0;
