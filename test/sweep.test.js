import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MODES } from '../src/physics/model.js';
import { emptyTune } from '../src/physics/tuning.js';
import { changesFor, editTunes, openCar, withTunes } from '../src/save/garage.js';
import { TUNE_MODES } from '../src/save/records.js';
import { openSave, putStockCar } from '../src/save/savefile.js';
import { defaultConfig, setupKey } from '../src/state.js';
import { fileTunes, restoreCar, storedTunes, tuneOne } from '../src/sweep.js';
import { makeProfile } from './synthetic.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'));
const game = read('game');
const full = { ...defaultConfig('SKYLINE'), levels: new Array(10).fill(3) };
const quick = { budgetMs: 40 };

const tuneAll = (base, tunes) => Object.fromEntries(MODES.map((mode) => [mode, tuneOne(game, { ...base, mode, tune: tunes[mode] }, quick)]));
const tunesOf = (runs) => Object.fromEntries(MODES.map((mode) => [mode, runs[mode].after.tune]));

test('every race type gets its own setup for the same car and parts', () => {
  const runs = tuneAll(full, storedTunes({}, full));
  for (const mode of MODES) {
    assert.ok(runs[mode].message, mode);
    assert.equal(runs[mode].after.mode, mode);
    assert.deepEqual(runs[mode].after.levels, full.levels);
  }
  const other = { ...defaultConfig('MIATA'), mode: 'drag' };
  const before = { current: full, setups: { [setupKey(other)]: other } };
  const filed = fileTunes(before, full, tunesOf(runs));
  for (const mode of MODES) assert.deepEqual(filed.setups[setupKey({ ...full, mode })].tune, runs[mode].after.tune, mode);
  assert.deepEqual(filed.current, runs[full.mode].after);
  assert.deepEqual(filed.setups[setupKey(other)], other);
  assert.deepEqual(restoreCar(filed, before), before);
});

test('a filed tuning is only the start if it was made with the same parts', () => {
  const tune = { ...emptyTune(), s: { 9: 0.5 } };
  const drag = { ...full, mode: 'drag', tune };
  const drift = { ...full, mode: 'drift', levels: new Array(10).fill(1), tune };
  const starts = storedTunes({ [setupKey(drag)]: drag, [setupKey(drift)]: drift }, full);
  assert.deepEqual(starts.drag, tune);
  assert.deepEqual(starts.drift, emptyTune());
  assert.equal(starts.circuit, full.tune);
});

test('taking it back in another race type shows what was there for it', () => {
  const drag = { ...full, mode: 'drag', tune: { ...emptyTune(), s: { 9: 0.5 } } };
  const before = { current: full, setups: { [setupKey(drag)]: drag } };
  const filed = fileTunes(before, full, Object.fromEntries(MODES.map((mode) => [mode, { ...emptyTune(), s: { 9: -0.5 } }])));
  const onDrag = { ...filed, current: filed.setups[setupKey(drag)] };
  assert.deepEqual(restoreCar(onDrag, before).current, drag);
  const onUrl = { ...filed, current: filed.setups[setupKey({ ...full, mode: 'url' })] };
  assert.deepEqual(restoreCar(onUrl, before).current, { ...full, mode: 'url', tune: emptyTune() });
});

test('all race types of a saved car are written into the savegame', async () => {
  const stock = read('stockcars');
  const ids = game.original.cars.map((c) => c.id);
  const empty = await openSave(makeProfile([], { locked: 0 }), 'TESTER', ids);
  const save = putStockCar(empty, empty.profiles[0].path, { group: 'career', slot: 0 }, 'SKYLINE', stock.SKYLINE, ids);
  const car = save.profiles[0].cars[0];
  const opened = openCar(game, 'installed', car);
  const base = { ...opened.config, levels: full.levels, parts: undefined };
  const edit = { ...opened, config: base };
  const runs = tuneAll(base, editTunes(edit));
  const changes = changesFor(game, withTunes(edit, tunesOf(runs)));
  assert.equal(changes.tunes.length, TUNE_MODES.length);
  assert.ok(changes.tunes.every(Boolean), 'every race type changed');
  assert.deepEqual(changesFor(game, withTunes(opened, editTunes(opened))), {});
});
