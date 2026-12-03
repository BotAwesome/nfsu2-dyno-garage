import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { snapshot } from '../src/analyze.js';
import { buildBase, installedParts, levelsOf, togglePart, withPackage } from '../src/physics/build.js';
import { changesFor, openCar, switchCarMode } from '../src/save/garage.js';
import { checkProfile, eaCrc, GROUPS, nameHash, PROFILE_SIZE } from '../src/save/profile.js';
import { changeCar, exportSave, openSave } from '../src/save/savefile.js';
import { bytesFromTune, tuneFromBytes } from '../src/save/tune.js';
import { writeZip, zipCrc } from '../src/save/zip.js';
import { defaultConfig, sanitizeConfig } from '../src/state.js';

const game = JSON.parse(readFileSync(new URL('../src/data/game.json', import.meta.url), 'utf8'));
const ids = game.original.cars.map((c) => c.id);
const DATA = 0x24;

/** An artificial profile with the layout of the game; no player data involved. */
function makeProfile(cars) {
  const bytes = new Uint8Array(PROFILE_SIZE);
  const v = new DataView(bytes.buffer);
  const dataSize = PROFILE_SIZE - DATA;
  [0x4d433032, PROFILE_SIZE, 8, dataSize].forEach((value, i) => v.setUint32(i * 4, value, true));
  v.setUint32(0x1c, 0x10d, true);
  v.setUint32(0x20, dataSize, true);
  bytes.set([...'TESTER'].map((c) => c.charCodeAt(0)), DATA + 0xd201);
  for (const { group, slot, carId, parts = [], levels = [] } of cars) {
    const at = DATA + GROUPS[group].start + slot * GROUPS[group].stride;
    const body = at + 20;
    v.setFloat32(at + 8, 123.5, true);
    v.setUint32(at + 12, 1, true);
    v.setUint32(body + 8, nameHash(carId), true);
    for (const id of parts) bytes[body + 0x304 + id] = 1;
    levels.forEach((level, i) => v.setFloat32(body + 0x2b4 + i * 4, level, true));
    bytes.fill(100, body + 0x348, body + 0x348 + 5 * 41);
  }
  v.setUint32(0x10, eaCrc(bytes.subarray(0x1c, 0x24)), true);
  v.setUint32(0x14, eaCrc(bytes.subarray(DATA)), true);
  v.setUint32(0x18, eaCrc(bytes.subarray(0, 0x18)), true);
  return bytes;
}

const upgraded = [...installedParts(game.installed, new Array(10).fill(3))].sort((a, b) => a - b);
const profile = () => makeProfile([
  { group: 'myCars', slot: 0, carId: 'SKYLINE', parts: upgraded, levels: buildBase(game.installed.cars[0], game.installed, [], upgraded).typeLevels },
  { group: 'career', slot: 1, carId: 'COROLLA' },
]);
const changedAt = (a, b) => a.reduce((list, v, i) => (v === b[i] ? list : [...list, i]), []);

test('stock results match the game for the Corolla', () => {
  const run = snapshot(game, { ...defaultConfig('COROLLA'), dataset: 'installed' });
  assert.equal(run.vmax.toFixed(1), '201.2');
  assert.equal(run.rating.toFixed(3), '144.121');
  assert.deepEqual([run.accel, run.top, run.handling].map((v) => v.toFixed(3)), ['0.030', '0.030', '0.355']);
});

test('a profile is read with its name and cars', async () => {
  const save = await openSave(profile(), 'TESTER', ids);
  assert.equal(save.type, 'profile');
  assert.equal(save.profiles[0].name, 'TESTER');
  assert.deepEqual(save.profiles[0].cars.map((c) => [c.key, c.carId, c.parts.length]), [['career:1', 'COROLLA', 0], ['myCars:0', 'SKYLINE', upgraded.length]]);
});

test('damaged and foreign files are refused', async () => {
  const bytes = profile();
  bytes[2000] ^= 1;
  assert.throws(() => checkProfile(bytes), { key: 'save.damaged' });
  await assert.rejects(openSave(new Uint8Array(100), 'x', ids), { key: 'save.notProfile' });
});

test('opening a car without changing anything writes nothing', async () => {
  const save = await openSave(profile(), 'TESTER', ids);
  for (const car of save.profiles[0].cars) {
    assert.deepEqual(changesFor(game, openCar(game, 'installed', car)), {});
  }
});

test('a tuning change touches only that race type and the checksums', async () => {
  const bytes = profile();
  const save = await openSave(bytes, 'TESTER', ids);
  const car = save.profiles[0].cars.find((c) => c.carId === 'SKYLINE');
  let edit = switchCarMode(openCar(game, 'installed', car), 'drag');
  edit = { ...edit, config: { ...edit.config, tune: { ...edit.config.tune, s: { 9: 0.254 } } } };
  edit = switchCarMode(edit, 'drift');
  const changes = changesFor(game, edit);
  assert.deepEqual(Object.keys(changes), ['tunes']);
  assert.deepEqual(changes.tunes.map(Boolean), [false, true, false, false, false]);
  assert.equal(changes.tunes[1][9], 125);

  const out = await exportSave(changeCar(save, 'TESTER', car, changes, ids));
  const body = DATA + GROUPS.myCars.start + 20;
  const slider = body + 0x348 + 41 + 9;
  assert.deepEqual(changedAt(out, bytes).filter((i) => i >= DATA), [slider]);
  assert.ok(changedAt(out, bytes).every((i) => i === slider || (i >= 0x14 && i < 0x1c)));
  checkProfile(out);
});

test('changed parts and uniques are written with matching package levels; the rating stays', async () => {
  const save = await openSave(profile(), 'TESTER', ids);
  const car = save.profiles[0].cars.find((c) => c.carId === 'COROLLA');
  const edit = openCar(game, 'installed', car);
  edit.config = { ...edit.config, parts: undefined, levels: new Array(10).fill(3), uniques: { engine: true } };
  const next = changeCar(save, 'TESTER', car, changesFor(game, edit), ids);
  const written = next.profiles[0].cars.find((c) => c.carId === 'COROLLA');
  assert.deepEqual(written.parts, upgraded);
  assert.deepEqual(written.uniques, [0, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
  assert.equal(written.rating, car.rating);
  assert.ok(written.levels.every((level) => level > 1 && level <= 3.001), written.levels.join());
});

test('a nfsu2.xyz ZIP keeps its other files byte for byte', async () => {
  const bytes = profile();
  const note = new TextEncoder().encode('settings stay as they are');
  const entry = (name, data) => {
    const nameBytes = new TextEncoder().encode(name);
    return { name, nameBytes, flags: 0, method: 0, time: 0, crc: zipCrc(data), size: data.length, data };
  };
  const zip = await writeZip([entry('NFS Underground 2/TESTER/TESTER', bytes), entry('NFS Underground 2/TESTER/settings.ini', note)]);
  const save = await openSave(zip, 'saves.zip', ids);
  assert.equal(save.type, 'zip');
  const car = save.profiles[0].cars.find((c) => c.carId === 'SKYLINE');
  const edit = openCar(game, 'original', car);
  edit.config = { ...edit.config, tune: { ...edit.config.tune, s: { 9: -0.5 } } };
  const out = await openSave(await exportSave(changeCar(save, save.profiles[0].path, car, changesFor(game, edit), ids)), 'saves.zip', ids);
  assert.deepEqual(out.entries.map((e) => e.name), save.entries.map((e) => e.name));
  assert.deepEqual([...out.entries[1].data], [...note]);
  assert.equal(out.profiles[0].cars.find((c) => c.carId === 'SKYLINE').tunes[0][9], 50);
});

test('tuning bytes survive the round trip', () => {
  const bytes = Array.from({ length: 41 }, (_, i) => (i * 7) % 201);
  assert.deepEqual(bytesFromTune(tuneFromBytes(bytes), bytes), bytes);
});

test('single parts can be added and removed', () => {
  const data = game.installed;
  const stageOne = installedParts(data, [0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
  const stageTwo = withPackage(data, stageOne, 4, 2);
  assert.deepEqual(levelsOf(data, stageTwo), [0, 0, 0, 0, 2, 0, 0, 0, 0, 0]);
  assert.deepEqual(togglePart(data, new Set(stageTwo), stageTwo[0], false), stageTwo.slice(1));
});

test('imported setups keep only valid part ids', () => {
  const config = sanitizeConfig(game, { ...defaultConfig('RX7'), parts: [5, 5, -1, 68, 2.5, 'x', 3] });
  assert.deepEqual(config.parts, [3, 5]);
});
