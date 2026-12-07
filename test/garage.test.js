import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { careerState } from '../src/save/career.js';
import { changesFor, openCar } from '../src/save/garage.js';
import { checkProfile, DATA, GROUPS, nameHash } from '../src/save/profile.js';
import { newRecord } from '../src/save/records.js';
import { changeCar, exportSave, finishCareer, openSave, putStockCar, relinkGarage, removeCar, revealShops, setMoney, unlockParts } from '../src/save/savefile.js';
import { fingerprint, isLinked } from '../src/save/web.js';
import { readZip } from '../src/save/zip.js';
import { handleOf, makeGarage, makeGarage2, makeModParts, makeProfile, makeZip, reseal, STOCK_HANDLE } from './synthetic.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'));
const game = read('game');
const stock = read('stockcars');
const career = read('career');
const ids = game.original.cars.map((c) => c.id);
const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const recordOf = (bytes, group, slot) => {
  const at = DATA + GROUPS[group].start + slot * GROUPS[group].stride;
  return bytes.subarray(at, at + GROUPS[group].stride);
};
const drivenCar = (bytes) => view(bytes).getUint32(DATA + 0xad5b, true);
const carAt = (save, key) => save.profiles[0].slots.find((s) => s.key === key).car;
const put = (save, group, slot, carId) => putStockCar(save, save.profiles[0].path, { group, slot }, carId, stock[carId], ids);

/** A backup as the browser game writes it: profile, a bound GARAGE.DAT and MODPARTS.DAT. */
async function backup(cars, { linked = true } = {}) {
  const profile = makeProfile(cars, { locked: 3 });
  const garage = makeGarage();
  if (linked) garage.set(fingerprint(profile), 8);
  const modparts = makeModParts([handleOf(0), handleOf(1)]);
  return openSave(await makeZip({ TESTER: profile, 'GARAGE.DAT': garage, 'MODPARTS.DAT': modparts }), 'saves.zip', ids);
}
const pair = [{ group: 'career', slot: 0, carId: 'COROLLA' }, { group: 'career', slot: 1, carId: 'MIATA' }];

test('a backup full of screenshots opens', async () => {
  const shot = new Uint8Array(70 * 1024 * 1024);
  const bytes = await makeZip({ TESTER: makeProfile(pair), 'shot.png': shot });
  const save = await openSave(bytes, 'saves.zip', ids);
  assert.equal(save.profiles[0].cars.length, 2);
});

test('every car of the game has a stock record', () => {
  assert.deepEqual(Object.keys(stock), ids);
  for (const id of ids) assert.equal(stock[id].keys.length, 170);
});

test('all slots are listed, filled or free', async () => {
  const save = await backup(pair);
  const { slots } = save.profiles[0];
  assert.equal(slots.length, 5 + 5 + 20);
  assert.deepEqual(slots.filter((s) => s.car).map((s) => s.key), ['career:0', 'career:1']);
  assert.deepEqual(slots.filter((s) => s.locked).map((s) => s.key), ['career:3', 'career:4']);
});

test('a new car fills exactly its slot, with the record the game would create', async () => {
  const bytes = makeProfile(pair);
  const save = await openSave(bytes, 'TESTER', ids);
  const out = await exportSave(put(save, 'career', 2, 'SKYLINE'));
  checkProfile(out);
  assert.deepEqual([...recordOf(out, 'career', 2)], [...newRecord('SKYLINE', stock.SKYLINE, { handle: handleOf(2), career: true })]);
  const at = DATA + GROUPS.career.start + 2 * GROUPS.career.stride;
  const elsewhere = out.findIndex((v, i) => v !== bytes[i] && (i < 0x14 || i >= 0x1c) && (i < at || i >= at + GROUPS.career.stride));
  assert.equal(elsewhere, -1);
});

test('a locked slot is opened, and a career without a car drives the new one', async () => {
  const save = await openSave(makeProfile([], { locked: 1 }), 'TESTER', ids);
  const next = put(save, 'career', 3, 'SUPRA');
  assert.equal(next.profiles[0].slots[3].locked, false);
  assert.equal(carAt(next, 'career:3').carId, 'SUPRA');
  assert.equal(drivenCar(next.profiles[0].bytes), handleOf(3));
});

test('a My Cars slot gets its own handle, and a stock car there can be tuned', async () => {
  const save = await openSave(makeProfile(pair), 'TESTER', ids);
  const next = put(save, 'myCars', 4, 'RX7');
  const car = carAt(next, 'myCars:4');
  assert.equal(view(recordOf(next.profiles[0].bytes, 'myCars', 4)).getUint32(4, true), nameHash('TUNED_CAR_4'));
  assert.deepEqual(car.parts, []);
  assert.deepEqual(changesFor(game, openCar(game, 'installed', car)), {});
});

test('the last career car of slots 1-5 stays; another one can go and the career moves on', async () => {
  const save = await openSave(makeProfile(pair), 'TESTER', ids);
  const path = save.profiles[0].path;
  const one = removeCar(save, path, { group: 'career', slot: 0 }, ids);
  assert.equal(carAt(one, 'career:0'), null);
  assert.equal(drivenCar(one.profiles[0].bytes), handleOf(1));
  assert.throws(() => removeCar(one, path, { group: 'career', slot: 1 }, ids), { key: 'save.lastCar' });
});

test('removing a car of My Cars leaves its slot free', async () => {
  const save = await openSave(makeProfile([...pair, { group: 'myCars', slot: 0, carId: 'GTO' }]), 'TESTER', ids);
  const gone = nameHash('TUNED_CAR_0');
  // The game's "last car used" for single races may point at the removed car.
  view(save.profiles[0].bytes).setUint32(DATA + 0xc5ab, gone, true);
  reseal(save.profiles[0].bytes);
  const next = removeCar(save, 'TESTER', { group: 'myCars', slot: 0 }, ids);
  assert.equal(carAt(next, 'myCars:0'), null);
  assert.equal(view(next.profiles[0].bytes).getUint32(DATA + 0xc5ab, true), STOCK_HANDLE);
  assert.equal(drivenCar(next.profiles[0].bytes), handleOf(0));
});

test('changing a car in a backup keeps GARAGE.DAT and MODPARTS.DAT bound to the profile', async () => {
  const save = await backup(pair);
  const edit = openCar(game, 'original', carAt(save, 'career:1'));
  edit.config = { ...edit.config, tune: { ...edit.config.tune, s: { 9: 0.2 } } };
  const next = changeCar(save, save.profiles[0].path, edit.car, changesFor(game, edit), ids);
  const out = await openSave(await exportSave(next), 'saves.zip', ids);
  const { bytes, garage, modparts } = out.profiles[0];
  assert.ok(isLinked(garage.bytes, bytes) && garage.linked);
  assert.deepEqual([...modparts.bytes.subarray(28, 36)], [...fingerprint(bytes)]);
  assert.equal(view(modparts.bytes).getUint32(8, true), 3);
});

test('a replaced car loses its mod parts; the other cars keep theirs', async () => {
  const save = await backup(pair);
  const { modparts, bytes } = put(save, 'career', 1, 'SUPRA').profiles[0];
  assert.equal(view(modparts.bytes).getUint32(8, true), 2);
  assert.equal(view(modparts.bytes).getUint32(48, true), handleOf(0));
  assert.deepEqual([...modparts.bytes.subarray(28, 36)], [...fingerprint(bytes)]);
});

test('slots 6-10 live in GARAGE.DAT', async () => {
  const save = await backup(pair);
  const next = put(save, 'extra', 2, 'RX8');
  const out = await openSave(await exportSave(next), 'saves.zip', ids);
  assert.equal(carAt(out, 'extra:2').carId, 'RX8');
  assert.deepEqual([...out.profiles[0].bytes], [...save.profiles[0].bytes]);
  const back = removeCar(out, out.profiles[0].path, { group: 'extra', slot: 2 }, ids);
  assert.equal(carAt(back, 'extra:2'), null);
});

test('a GARAGE.DAT of other cars is left alone until it is bound again', async () => {
  const save = await backup(pair, { linked: false });
  const path = save.profiles[0].path;
  assert.equal(save.profiles[0].garage.linked, false);
  assert.equal(save.profiles[0].slots.some((s) => s.group === 'extra'), false);
  assert.throws(() => put(save, 'extra', 0, 'RX8'), { key: 'save.noCar' });
  const untouched = await openSave(await exportSave(put(save, 'career', 2, 'RX8')), 'saves.zip', ids);
  assert.equal(untouched.profiles[0].garage.linked, false);
  const bound = relinkGarage(save, path, ids);
  assert.equal(bound.profiles[0].slots.filter((s) => s.group === 'extra').length, 5);
  assert.ok(isLinked(bound.profiles[0].garage.bytes, bound.profiles[0].bytes));
});

test('money is written with new checksums and refused outside its range', async () => {
  const save = await openSave(makeProfile(pair, { money: 1500 }), 'TESTER', ids);
  assert.equal(save.profiles[0].money, 1500);
  const next = setMoney(save, 'TESTER', 2_500_000, ids);
  const out = await openSave(await exportSave(next), 'TESTER', ids);
  assert.equal(out.profiles[0].money, 2_500_000);
  for (const bad of [-1, 1.5, 1e10, NaN]) assert.throws(() => setMoney(save, 'TESTER', bad, ids), { key: 'save.badValue' });
});

test('unlocking marks every part as bought for that car and leaves its money alone', async () => {
  const bytes = makeProfile(pair);
  const at = DATA + GROUPS.career.start;
  view(bytes).setUint32(at + 0x6c6, 777, true);
  const save = await openSave(reseal(bytes), 'TESTER', ids);
  assert.equal(save.profiles[0].slots[0].unlocked, false);
  const next = unlockParts(save, 'TESTER', [{ group: 'career', slot: 0 }], ids);
  assert.equal(next.profiles[0].slots[0].unlocked, true);
  assert.equal(next.profiles[0].slots[1].unlocked, false);
  const out = recordOf(next.profiles[0].bytes, 'career', 0);
  assert.equal(view(out).getUint32(0x6c6, true), 777);
  assert.deepEqual(next.profiles[0].cars.map((c) => c.parts), save.profiles[0].cars.map((c) => c.parts));
  assert.throws(() => unlockParts(save, 'TESTER', [{ group: 'career', slot: 4 }], ids), { key: 'save.noCar' });
});

test('completing the career wins every race, ends every stage and keeps money and cars', async () => {
  const save = await openSave(makeProfile(pair, { money: 4200 }), 'TESTER', ids);
  const before = careerState(save.profiles[0].bytes, career);
  assert.deepEqual(before, { stage: 0, won: 0, races: career.events.length });
  const next = finishCareer(save, 'TESTER', career, ids);
  const out = await openSave(await exportSave(next), 'TESTER', ids);
  assert.deepEqual(careerState(out.profiles[0].bytes, career), { stage: 6, won: career.events.length, races: career.events.length });
  assert.equal(out.profiles[0].money, 4200);
  assert.deepEqual(out.profiles[0].cars, save.profiles[0].cars);
  const again = finishCareer(next, 'TESTER', career, ids);
  assert.deepEqual([...again.profiles[0].bytes], [...next.profiles[0].bytes]);
});

test('showing the shops completes nothing', async () => {
  const save = await openSave(makeProfile(pair), 'TESTER', ids);
  const next = revealShops(save, 'TESTER', career, ids);
  assert.deepEqual(careerState(next.profiles[0].bytes, career), careerState(save.profiles[0].bytes, career));
});

test('slots 11-20 live in GARAGE2.DAT of nfsu2.xyz and bind to the profile like GARAGE.DAT', async () => {
  const profile = makeProfile(pair, { locked: 3 });
  const garage = makeGarage();
  const garage2 = makeGarage2();
  garage.set(fingerprint(profile), 8);
  garage2.set(fingerprint(profile), 8);
  const save = await openSave(await makeZip({ TESTER: profile, 'GARAGE.DAT': garage, 'GARAGE2.DAT': garage2, 'MODPARTS2.DAT': makeModParts([handleOf(10)]) }), 'saves.zip', ids);
  assert.equal(save.profiles[0].slots.filter((s) => s.group === 'extra2').length, 10);
  const next = put(save, 'extra2', 4, 'RX8');
  const bytes = await exportSave(next);
  const out = await openSave(bytes, 'saves.zip', ids);
  assert.equal(carAt(out, 'extra2:4').carId, 'RX8');
  assert.equal(carAt(out, 'extra:0'), null);
  assert.ok(readZip(bytes).some((e) => e.name.endsWith('GARAGE2.DAT')));
  const back = removeCar(out, out.profiles[0].path, { group: 'extra2', slot: 4 }, ids);
  assert.equal(carAt(back, 'extra2:4'), null);
});

test('a custom car of nfsu2.xyz shows with its own name and is tuned as its base car', async () => {
  const { physicsId } = await import('../src/save/garage.js');
  const { nameHash } = await import('../src/save/records.js');
  const { customCars } = await import('../src/save/web.js');
  const entry = new Uint8Array(32);
  const v = new DataView(entry.buffer);
  [nameHash('CAREER_SLOT_1'), nameHash('HS2000'), nameHash('RSX'), 0, 7].forEach((w, i) => v.setUint32(i * 4, w, true));
  v.setUint32(28, 12, true);
  const file = new Uint8Array(16 + 32);
  const f = new DataView(file.buffer);
  f.setUint32(0, 0x504d324e, true); f.setUint32(4, 1, true); f.setUint32(8, 1, true);
  file.set(entry, 16);
  assert.equal(customCars(file).get(nameHash('CAREER_SLOT_1')).base, nameHash('RSX'));
  assert.equal(physicsId({ carId: 'HS2000', custom: { base: 'RSX' } }), 'RSX');
  assert.equal(physicsId({ carId: 'RSX' }), 'RSX');
});
