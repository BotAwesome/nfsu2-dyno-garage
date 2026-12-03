// Lets the game itself judge the savegame editing: the stock and career data must still be the
// game's, garages changed with src/save/ must load in the game and be saved again byte for byte,
// and the game's shops must agree with unlocked parts and a completed career.
// usage: node verify-save.mjs [garages] [--show]
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CARS_SIZE, DATA, GROUPS, readCars, readSlot, stockRating } from '../../src/save/profile.js';
import { changeCar, finishCareer, openSave, putStockCar, removeCar, setMoney, unlockParts } from '../../src/save/savefile.js';
import { SaveError } from '../../src/save/errors.js';
import { nameHash } from '../../src/save/records.js';
import { wrapCars } from '../../test/synthetic.js';
import { data, runCareer, runDumpCars, runLoadCars } from './oracle.mjs';
import { readCareerData } from './careerdata.mjs';
import { readStockCars } from './stockcars.mjs';

const count = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 40);
const stock = JSON.parse(readFileSync(new URL('../../src/data/stockcars.json', import.meta.url), 'utf8'));
const career = JSON.parse(readFileSync(new URL('../../src/data/career.json', import.meta.url), 'utf8'));
const ids = data.installed.cars.map((c) => c.id);

let seed = 20261203;
const random = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * n);
};

const problems = [];
const check = (name, run) => {
  try {
    run();
  } catch (error) {
    problems.push(`${name}: ${error.message}`);
  }
};

check('stock cars', () => assert.deepEqual(readStockCars(), stock, 'src/data/stockcars.json differs from the game; run "npm run game:stock"'));

check('career data', () => assert.deepEqual(readCareerData(), career, 'src/data/career.json differs from the game; run "npm run game:stock"'));

const folder = mkdtempSync(join(tmpdir(), 'dyno-save-'));
try {
  const dump = join(folder, 'game.bin');
  runDumpCars(dump);
  const start = wrapCars(readFileSync(dump));
  check('stock list', () => {
    for (const id of ids) assert.equal(stockRating(start, stock[id].index), stock[id].rating, id);
  });
  const paths = [dump];
  const expected = [null];
  let actions = 0;
  for (let n = 0; n < count; n++) {
    let save = await openSave(start, 'GAME', ids);
    for (let step = 0; step < 12; step++) {
      const slots = save.profiles[0].slots;
      const slot = slots[random(slots.length)];
      const carId = ids[random(ids.length)];
      try {
        if (!slot.car || random(3) === 0) save = putStockCar(save, 'GAME', slot, carId, stock[carId], ids);
        else if (random(2) === 0) save = removeCar(save, 'GAME', slot, ids);
        else if (slot.car.carId) {
          const tunes = slot.car.tunes.map(() => (random(2) ? Array.from({ length: 41 }, () => 80 + random(41)) : null));
          save = changeCar(save, 'GAME', slot.car, { tunes }, ids);
        }
        actions++;
      } catch (error) {
        if (!(error instanceof SaveError && error.key === 'save.lastCar')) throw error;
      }
    }
    const bytes = save.profiles[0].bytes;
    const path = join(folder, `${n}.bin`);
    writeFileSync(path, bytes.subarray(DATA, DATA + CARS_SIZE));
    paths.push(path);
    expected.push(Array.from({ length: GROUPS.career.count }, (_, slot) => {
      const state = readSlot(bytes, 'career', slot);
      const car = readCars(bytes, ids).find((c) => c.group === 'career' && c.slot === slot);
      return [state.handle, 1, state.filled ? 1 : 0, state.locked ? 1 : 0, car ? nameHash(car.carId) : 0];
    }));
  }
  const results = runLoadCars(paths);
  results.forEach((result, i) => check(`garage ${i}`, () => {
    assert.equal(result.error, undefined);
    assert.equal(result.written, CARS_SIZE);
    assert.equal(result.differences, 0, `first difference at ${result.first}`);
    if (expected[i]) assert.deepEqual(result.career, expected[i]);
  }));
  console.log(`stock cars: ${Object.keys(stock).length}; garages loaded by the game: ${results.length - 1} with ${actions} changes`);

  // Money, bought parts and a completed career, as the game's own shop checks and statistics see them.
  let fresh = await openSave(start, 'GAME', ids);
  for (const slot of [0, 1]) fresh = putStockCar(fresh, 'GAME', { group: 'career', slot }, ids[slot], stock[ids[slot]], ids);
  fresh = setMoney(fresh, 'GAME', 123456, ids);
  const unlocked = unlockParts(fresh, 'GAME', [{ group: 'career', slot: 0 }], ids);
  const finished = finishCareer(fresh, 'GAME', career, ids);
  const states = [fresh, unlocked, finished].map((save, i) => {
    const path = join(folder, `career${i}.bin`);
    writeFileSync(path, save.profiles[0].bytes.subarray(DATA));
    return path;
  });
  const [before, bought, after] = runCareer(states);
  check('career', () => {
    for (const result of [before, bought, after]) assert.equal(result.error, undefined);
    assert.deepEqual([before.money, before.stage, before.events], [123456, 0, 0]);
    assert.ok(before.open < before.parts, 'a new career already has everything open');
    assert.deepEqual(before.bought.slice(0, 2), [0, 0]);
    assert.deepEqual(bought.bought.slice(0, 2), [128, 0]);
    assert.deepEqual([after.money, after.stage, after.events, after.gated], [123456, 6, 1, 1]);
    assert.equal(after.open, after.parts);
  });
  console.log(`career: ${before.open} of ${before.parts} shop levels open at the start, ${after.open} after completing`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}

console.log(`problems: ${problems.length}`);
if (process.argv.includes('--show') && problems.length) console.log(problems[0]);
process.exit(problems.length ? 1 : 0);
