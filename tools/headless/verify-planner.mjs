// Lets the game judge planned cars: random looks for every car, written with src/save/, must load
// in the game and be saved again byte for byte.
// usage: node verify-planner.mjs [looks per car] [--show]
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPlanner } from '../../src/planner/model.js';
import { CARS_SIZE, DATA } from '../../src/save/profile.js';
import { openSave, putLook } from '../../src/save/savefile.js';
import { wrapCars } from '../../test/synthetic.js';
import { runDumpCars, runLoadCars } from './oracle.mjs';

const rounds = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 4);
const read = (name) => JSON.parse(readFileSync(new URL(`../../src/data/${name}.json`, import.meta.url), 'utf8'));
const planners = read('planner');
const stock = read('stockcars');
const cars = Object.keys(stock);

let seed = 20261203;
const random = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * n);
};

function randomLook(planner) {
  let keys = [...planner.stock];
  const widebody = planner.item('widebody');
  const ids = planner.allItems(keys).map((i) => i.id).sort((a, b) => (b === widebody.id) - (a === widebody.id));
  for (const id of ids) {
    const item = planner.allItems(keys).find((i) => i.id === id);
    if (!item) continue;
    const options = planner.options(item, keys);
    const option = options[random(options.length)];
    const variants = [option.key, option.carbon, ...(option.sizes?.map((s) => s.key) ?? [])].filter((k) => k !== undefined);
    keys = planner.choose(item, keys, variants[random(variants.length)]);
  }
  return keys;
}

const folder = mkdtempSync(join(tmpdir(), 'dyno-planner-'));
const problems = [];
try {
  const dump = join(folder, 'game.bin');
  runDumpCars(dump);
  const start = wrapCars(readFileSync(dump));
  const paths = [];
  let choices = 0;
  for (let round = 0; round < rounds; round++) {
    for (const carId of cars) {
      const planner = openPlanner(planners, stock, carId);
      const keys = randomLook(planner);
      choices += planner.changes(keys).length;
      const slot = round % 2 ? { group: 'myCars', slot: 3 } : { group: 'career', slot: 1 };
      const save = putLook(await openSave(start, 'GAME', cars), 'GAME', { ...slot, carId, stock: stock[carId] }, keys, { unlock: round % 4 === 2 }, cars);
      const path = join(folder, `${round}-${carId}.bin`);
      writeFileSync(path, save.profiles[0].bytes.subarray(DATA, DATA + CARS_SIZE));
      paths.push(path);
    }
  }
  runLoadCars(paths).forEach((result, i) => {
    try {
      assert.equal(result.error, undefined);
      assert.equal(result.written, CARS_SIZE);
      assert.equal(result.differences, 0, `first difference at ${result.first}`);
    } catch (error) {
      problems.push(`${paths[i]}: ${error.message}`);
    }
  });
  console.log(`planned cars loaded by the game: ${paths.length} with ${choices} choices`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}

console.log(`problems: ${problems.length}`);
if (process.argv.includes('--show') && problems.length) console.log(problems[0]);
process.exit(problems.length ? 1 : 0);
