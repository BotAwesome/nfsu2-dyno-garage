import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { analyze, snapshot } from '../src/analyze.js';
import { createI18n, LANGUAGES, browserLanguage } from '../src/i18n/index.js';
import { optimize } from '../src/physics/optimizer.js';
import { MODES } from '../src/physics/model.js';
import { assemble, curveValue, emptyTune, moveBar, prepare } from '../src/physics/tuning.js';
import { defaultConfig, sanitizeConfig, sanitizePrefs, sanitizeSetups, withSetup } from '../src/state.js';

const game = JSON.parse(readFileSync(new URL('../src/data/game.json', import.meta.url), 'utf8'));
const stage = (carId, level, mode = 'circuit') => ({ ...defaultConfig(carId), mode, levels: new Array(10).fill(level) });
const sum = (list) => list.reduce((a, b) => a + b, 0);

test('game data holds 31 player cars', () => {
  assert.equal(game.original.cars.length, 31);
  assert.equal(game.installed.cars.length, 31);
  assert.equal(game.exe.verified, true);
});

test('stock power matches factory figures (hp = Nm × rpm ÷ 7121)', () => {
  const factory = { SKYLINE: 277, MUSTANGGT: 300, GTO: 349, RSX: 200, CIVIC: 159, IMPREZAWRX: 300, '350Z': 287, G35: 279, LANCEREVO8: 270, IS300: 214, '3000GT': 320, RX8: 237 };
  for (const [carId, hp] of Object.entries(factory)) {
    const found = analyze(game, stage(carId, 0)).summary.hp;
    assert.ok(Math.abs(found - hp) < 1.5, `${carId}: ${found.toFixed(1)} instead of ${hp}`);
  }
});

// Values read from a "Dyno Results" screenshot of the game; the car was identified by them
// (Corolla AE86 with engine, turbo and ECU level 3).
test('peak torque and power match an in-game results screen', () => {
  const run = snapshot(game, { ...defaultConfig('COROLLA'), levels: [0, 0, 0, 3, 3, 0, 0, 3, 0, 0] });
  assert.ok(Math.abs(run.kw - 319.8) < 0.1, `${run.kw} kW`);
  assert.equal(run.kwRpm, 8950);
  assert.ok(Math.abs(run.nm - 365.7) < 0.05, `${run.nm} Nm`);
  assert.equal(run.nmRpm, 7950);
});

// "Dyno Results" of a stock Corolla AE86, read in a running game on 2026-12-03.
test('stock Corolla matches the in-game dyno run', () => {
  const run = snapshot(game, stage('COROLLA', 0));
  assert.ok(Math.abs(run.kw - 83.6) < 0.05 && run.kwRpm === 6650, `${run.kw} kW @ ${run.kwRpm}`);
  assert.ok(Math.abs(run.nm - 129.9) < 0.05 && run.nmRpm === 5000, `${run.nm} Nm @ ${run.nmRpm}`);
  // The screen cuts off after two digits: 8.536 reads 8.53, 24.908 reads 24.90.
  assert.equal(Math.floor(run.t60 * 100) / 100, 8.53);
  assert.equal(Math.floor(run.t100 * 100) / 100, 24.9);
});

test('every car gives finite values in every race type', () => {
  for (const car of game.original.cars) {
    for (const mode of MODES) {
      for (const level of [0, 3]) {
        const a = analyze(game, stage(car.id, level, mode));
        for (const [name, value] of Object.entries({
          hp: a.summary.hp, q: a.t.quarter.time, lap: a.t.track.time, bal: a.t.bal, latG: a.t.latG, vmax: a.t.vmax,
          t60: a.game.t60, quarter: a.game.quarter,
        })) assert.ok(Number.isFinite(value), `${car.id} ${mode} L${level}: ${name} = ${value}`);
      }
    }
  }
});

test('dyno runs carry three ratings between 0 and 1', () => {
  for (const car of game.original.cars) {
    const run = snapshot(game, stage(car.id, 3));
    for (const key of ['accel', 'top', 'handling']) assert.ok(run[key] > 0 && run[key] <= 1, `${car.id} ${key} = ${run[key]}`);
  }
});

test('dyno bars move torque around instead of creating it', () => {
  const config = stage('SKYLINE', 3);
  const prep = prepare(game, config);
  const curve = prep.curves.ecu;
  const total = (fracs) => sum(curve.map((range, i) => curveValue(range, fracs[i]))) * 1000;
  const moved = moveBar(curve, emptyTune().ecu, 1, -0.5, game.exe.redistribute);
  assert.notDeepEqual(moved, emptyTune().ecu);
  assert.ok(Math.abs(total(moved) - total(emptyTune().ecu)) < 0.5, `${total(moved)} vs ${total(emptyTune().ecu)}`);

  // Many small steps (dragging the slider) must not lose torque either.
  let dragged = emptyTune().ecu;
  for (let step = 1; step <= 30; step++) dragged = moveBar(curve, dragged, 1, -step / 100, game.exe.redistribute);
  assert.ok(Math.abs(total(dragged) - total(emptyTune().ecu)) < 0.5, `${total(dragged)} vs ${total(emptyTune().ecu)}`);
});

test('loading a setup keeps the torque sum', () => {
  const config = stage('SKYLINE', 3);
  const prep = prepare(game, config);
  const base = assemble(prep, config).R.torque;
  const tune = { ...emptyTune(), ecu: [-1, 0, 0, 0, 0, 0, 0, 0, 0] };
  const changed = assemble(prep, { ...config, tune });
  assert.ok(Math.abs(sum(changed.R.torque) - sum(base)) < 1e-6);
  assert.ok(changed.renormNm > 0);
});

test('optimizer improves the goal in every race type and stays below 500 ms', () => {
  for (const mode of MODES) {
    const found = optimize(game, stage('SKYLINE', 3, mode));
    assert.ok(found.bestCost < found.startCost, `${mode}: ${found.startCost} → ${found.bestCost}`);
    assert.ok(found.ms < 500, `${mode}: ${found.ms.toFixed(0)} ms`);
  }
});

// The search is time-limited, so under load the dyno time may stay equal instead of improving.
test('the drag optimum is not slower on the game dyno', () => {
  const config = stage('SKYLINE', 3, 'drag');
  const found = optimize(game, config);
  const before = analyze(game, config);
  const after = analyze(game, { ...config, tune: found.tune });
  assert.ok(after.t.quarter.time < before.t.quarter.time);
  assert.ok(after.game.quarter <= before.game.quarter, `${before.game.quarter} → ${after.game.quarter}`);
});

test('the drift optimum lands in the oversteer window', () => {
  const config = stage('SKYLINE', 3, 'drift');
  const after = analyze(game, { ...config, tune: optimize(game, config).tune });
  assert.ok(after.t.bal >= 40 && after.t.bal <= 70, `balance ${after.t.bal}`);
});

test('import drops unknown fields and clamps values', () => {
  assert.throws(() => sanitizeConfig(game, { carId: 'NOPE' }), { key: 'error.unknownCar' });
  assert.throws(() => sanitizeConfig(game, null), { key: 'error.noData' });
  const config = sanitizeConfig(game, { carId: 'CIVIC', mode: 'x', levels: [9, -2, 'a'], tune: { s: { 9: 7, 99: 1 }, ecu: [5, 'x'] }, uniques: { turbo: 1, nos: true } });
  assert.equal(config.mode, 'circuit');
  assert.deepEqual(config.levels.slice(0, 3), [3, 0, 0]);
  assert.deepEqual(config.tune.s, { 9: 1 });
  assert.deepEqual(config.tune.ecu.slice(0, 2), [1, 0]);
  assert.deepEqual(config.uniques, { nos: true });
  assert.deepEqual(Object.keys(sanitizeSetups(game, { a: { carId: 'CIVIC', mode: 'drag' }, b: 5 })), ['CIVIC|drag']);
});

test('setups are filed per car and race type', () => {
  const drag = stage('CIVIC', 2, 'drag');
  const setups = withSetup(withSetup({}, drag), stage('CIVIC', 3, 'drift'));
  assert.deepEqual(Object.keys(setups).sort(), ['CIVIC|drag', 'CIVIC|drift']);
  assert.deepEqual(Object.keys(withSetup(setups, stage('CIVIC', 0, 'drag'))), ['CIVIC|drift']);
});

test('every language provides the same keys and placeholders as English', () => {
  const [english, ...others] = LANGUAGES;
  assert.equal(english.code, 'en');
  const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();
  for (const language of others) {
    assert.deepEqual(Object.keys(language.messages).sort(), Object.keys(english.messages).sort(), language.code);
    for (const [key, text] of Object.entries(english.messages)) {
      assert.equal(placeholders(language.messages[key]), placeholders(text), `${language.code} ${key}`);
    }
  }
});

test('without a choice the language of the browser is used', () => {
  assert.equal(browserLanguage(['pt-PT', 'en']), 'pt-BR');
  assert.equal(browserLanguage(['ja', 'fr-CA', 'de']), 'fr');
  assert.equal(browserLanguage(['ru-RU']), 'ru');
  assert.equal(browserLanguage(['es-419']), 'es');
  assert.equal(sanitizePrefs(null, ['de-AT']).lang, 'de');
  // Older versions saved English without being asked; anything else was a choice.
  assert.equal(sanitizePrefs({ lang: 'en' }, ['fr']).lang, 'fr');
  assert.equal(sanitizePrefs({ lang: 'de' }, ['fr']).lang, 'de');
  assert.equal(sanitizePrefs({ lang: 'en', chosen: true }, ['fr']).lang, 'en');
  assert.equal(sanitizePrefs({ lang: 'fr', chosen: false }, ['ru']).lang, 'ru');
});

test('all keys used in the source exist', () => {
  const english = LANGUAGES[0].messages;
  const files = ['App', 'ui/kit', 'ui/CarSelect', 'ui/CarPicker', 'ui/DynoGraph', 'ui/DynoResults', 'ui/AutoTune', 'ui/QuickTune', 'ui/expert/Compare', 'ui/expert/Tuning', 'ui/expert/Telemetry', 'ui/expert/TestRun', 'ui/expert/CarData', 'ui/expert/Setups', 'ui/MyGarage', 'ui/GarageSlots', 'ui/CareerPanel', 'ui/Transfer', 'ui/TopBar', 'ui/SaveButton', 'ui/ModeBar', 'ui/Glyph', 'ui/Logo', 'ui/CopyTune', 'ui/Welcome', 'ui/planner/Planner', 'ui/planner/Picker', 'ui/planner/Options', 'ui/planner/PlanBar', 'ui/planner/Stage', 'ui/planner/ToSave', 'ui/planner/SaveOffer', 'ui/planner/RandomPanel', 'ui/Reminder'];
  for (const file of files) {
    const source = readFileSync(new URL(`../src/${file}.jsx`, import.meta.url), 'utf8');
    for (const [, key] of source.matchAll(/\bt\('([\w.]+)'/g)) assert.ok(key in english, `${file}: ${key}`);
  }
});

test('language and unit preferences fall back to English and game units', () => {
  assert.deepEqual(sanitizePrefs(null, []), { lang: 'en', chosen: false, units: 'metric', view: 'simple' });
  assert.deepEqual(sanitizePrefs({ lang: 'xx', units: 'x', view: 'expert' }, ['ja-JP']), { lang: 'en', chosen: false, units: 'metric', view: 'expert' });
  assert.equal(createI18n('en', 'imperial').power(100, 0), '134 hp');
  assert.equal(createI18n('de', 'ps').power(100, 1), '136,0 PS');
  assert.equal(createI18n('de', 'metric').t('level.1'), 'Stufe 1');
});
