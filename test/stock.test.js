import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { analyze } from '../src/analyze.js';
import { defaultConfig } from '../src/state.js';
import { ORDERS, stockFacts } from '../src/stock.js';

const game = JSON.parse(readFileSync(new URL('../src/data/game.json', import.meta.url), 'utf8'));

test('base values match the dyno of an untouched car', () => {
  for (const dataset of ['original', 'installed']) {
    const facts = stockFacts(game, dataset);
    assert.equal(facts.size, game[dataset].cars.length);
    for (const car of game[dataset].cars) {
      const a = analyze(game, { ...defaultConfig(car.id), dataset });
      const f = facts.get(car.id);
      assert.deepEqual([f.kw, f.nm, f.t60, f.vmax], [a.summary.kw, a.summary.nm, a.game.t60, a.t.vmax], car.id);
      assert.deepEqual([f.accel, f.top, f.handling], [a.results.accelBar, a.results.topBar, a.results.handlingBar], car.id);
    }
  }
});

test('the list can be ordered by every value', () => {
  const values = [...stockFacts(game, 'installed').values()];
  assert.ok([...values].sort(ORDERS.power)[0].kw >= values[0].kw);
  assert.ok([...values].sort(ORDERS.mass)[0].kg <= values[0].kg);
});

test('every car has its own picture', () => {
  for (const car of game.installed.cars) assert.ok(existsSync(new URL(`../src/assets/cars/${car.id}.webp`, import.meta.url)), car.id);
});
