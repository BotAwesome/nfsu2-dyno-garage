import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { copyTunes, fitTune, freeSources, tunedModes } from '../src/copytune.js';
import { MODES } from '../src/physics/model.js';
import { emptyTune } from '../src/physics/tuning.js';
import { defaultConfig, setupKey } from '../src/state.js';

const game = JSON.parse(readFileSync(new URL('../src/data/game.json', import.meta.url), 'utf8'));
const full = (carId) => ({ ...defaultConfig(carId), levels: new Array(10).fill(3) });
const tune = { ...emptyTune(), s: { 0: 0.4, 9: -0.25, 16: 0.5 } };
tune.ecu[4] = 0.2;

test('a fully upgraded car takes over every position', () => {
  const found = fitTune(game, full('SUPRA'), tune);
  assert.deepEqual(found.tune, tune);
  assert.equal(found.skipped, 0);
});

test('settings without the needed part are left out and counted', () => {
  const found = fitTune(game, defaultConfig('SUPRA'), tune);
  assert.deepEqual(found.tune, emptyTune());
  assert.equal(found.skipped, 4);
});

test('race types the source has nothing for keep their tuning', () => {
  const mine = Object.fromEntries(MODES.map((mode) => [mode, { ...emptyTune(), s: { 9: 0.1 } }]));
  const found = copyTunes(game, full('SKYLINE'), mine, { drag: tune, drift: emptyTune() }, MODES);
  assert.deepEqual(found.taken, ['drag']);
  assert.deepEqual(found.tunes.drag, tune);
  assert.deepEqual(found.tunes.drift, mine.drift);
});

test('cars tuned without a savegame are offered once, with their tuned race types', () => {
  const setups = {};
  for (const config of [{ ...full('SUPRA'), tune }, { ...full('SUPRA'), mode: 'drag', tune }, full('MIATA')]) setups[setupKey(config)] = config;
  const sources = freeSources(setups);
  assert.deepEqual(sources.map((s) => s.carId), ['SUPRA']);
  assert.deepEqual(tunedModes(sources[0].tunes), ['circuit', 'drag']);
});
