import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { careerRaces, careerState } from '../src/save/career.js';
import { changesFor, openCar } from '../src/save/garage.js';
import { checkProfile, DATA, GROUPS, nameHash } from '../src/save/profile.js';
import { newRecord } from '../src/save/records.js';
import { changeCar, changeRaces, changeStage, copyCar, deleteProfile, duplicateProfile, exportSave, finishCareer, openSave, putLook, putStockCar, relinkGarage, removeCar, resetCar, revealShops, setMoney, swapCars, unlockParts } from '../src/save/savefile.js';
import { customColours, fingerprint, identityTag, isLinked } from '../src/save/web.js';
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
  assert.equal(slots.length, 5 + 5 + 10 + 20);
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

/** A backup with two cars whose paint is tuned, the first with an own colour. */
async function tuned() {
  const save = await backup(pair);
  const path = save.profiles[0].path;
  const car = carAt(save, 'career:0');
  const key = car.keys[63];
  const own = { 63: { [key]: { colour: [16, 12, 207], shimmer: null, flag: 0 } } };
  const keys = car.keys.slice();
  keys[1] += 7;
  return { save: putLook(save, path, { group: 'career', slot: 0, carId: 'COROLLA' }, keys, { own }, ids), path, own, key, keys };
}

test('a copy has the same car, parts and own colours; the original and the slot handle stay', async () => {
  const { save, path, key, keys } = await tuned();
  const out = copyCar(save, path, { group: 'career', slot: 0 }, { group: 'myCars', slot: 3 }, ids);
  const copy = carAt(out, 'myCars:3');
  assert.equal(copy.carId, 'COROLLA');
  assert.deepEqual(copy.keys, keys);
  assert.equal(view(recordOf(out.profiles[0].bytes, 'myCars', 3)).getUint32(4, true), nameHash('TUNED_CAR_3'));
  assert.deepEqual(carAt(out, 'career:0').keys, keys);
  assert.deepEqual(customColours(out.profiles[0].modparts.bytes, copy.hash, nameHash('TUNED_CAR_3'))[63][key].colour, [16, 12, 207]);
  assert.deepEqual(customColours(out.profiles[0].modparts.bytes, copy.hash, handleOf(0))[63][key].colour, [16, 12, 207]);
  checkProfile(out.profiles[0].bytes);
  assert.deepEqual(fingerprint(out.profiles[0].bytes), out.profiles[0].modparts.bytes.subarray(28, 36));
});

test('a copy into a career slot keeps what was bought, and replaces the car and colours there', async () => {
  const { save, path } = await tuned();
  const unlocked = unlockParts(save, path, [{ group: 'career', slot: 0 }], ids);
  const out = copyCar(unlocked, path, { group: 'career', slot: 0 }, { group: 'career', slot: 1 }, ids);
  assert.equal(carAt(out, 'career:1').carId, 'COROLLA');
  assert.ok(out.profiles[0].slots[1].unlocked);
  assert.equal(out.profiles[0].slots[1].locked, false);
  assert.equal(view(recordOf(out.profiles[0].bytes, 'career', 1)).getUint32(4, true), handleOf(1));
  // MIATA's slot had no colours, and none of the old car's entries are left.
  assert.deepEqual(customColours(out.profiles[0].modparts.bytes, nameHash('MIATA'), handleOf(1)), {});
});

test('two cars swap places with their colours; each slot keeps its handle', async () => {
  const { save, path, key, keys } = await tuned();
  const before = carAt(save, 'career:1');
  const out = swapCars(save, path, { group: 'career', slot: 0 }, { group: 'career', slot: 1 }, ids);
  assert.equal(carAt(out, 'career:0').carId, 'MIATA');
  assert.deepEqual(carAt(out, 'career:0').keys, before.keys);
  assert.equal(carAt(out, 'career:1').carId, 'COROLLA');
  assert.deepEqual(carAt(out, 'career:1').keys, keys);
  assert.equal(view(recordOf(out.profiles[0].bytes, 'career', 0)).getUint32(4, true), handleOf(0));
  assert.equal(view(recordOf(out.profiles[0].bytes, 'career', 1)).getUint32(4, true), handleOf(1));
  const mp = out.profiles[0].modparts.bytes;
  assert.deepEqual(customColours(mp, nameHash('COROLLA'), handleOf(0)), {});
  assert.deepEqual(customColours(mp, nameHash('COROLLA'), handleOf(1))[63][key].colour, [16, 12, 207]);
  // Swapping back gives the colours back to the first slot.
  const back = swapCars(out, path, { group: 'career', slot: 0 }, { group: 'career', slot: 1 }, ids);
  assert.deepEqual(customColours(back.profiles[0].modparts.bytes, nameHash('COROLLA'), handleOf(0))[63][key].colour, [16, 12, 207]);
  assert.deepEqual(customColours(back.profiles[0].modparts.bytes, nameHash('COROLLA'), handleOf(1)), {});
  assert.throws(() => swapCars(save, path, { group: 'career', slot: 0 }, { group: 'career', slot: 2 }, ids), { key: 'save.noCar' });
});

test('back to series gives the dealer car in the same slot and drops its own colours', async () => {
  const { save, path } = await tuned();
  const out = resetCar(save, path, { group: 'career', slot: 0 }, stock.COROLLA, ids);
  assert.deepEqual(carAt(out, 'career:0').keys, stock.COROLLA.keys);
  assert.deepEqual([...recordOf(out.profiles[0].bytes, 'career', 0)], [...newRecord('COROLLA', { ...stock.COROLLA, rating: carAt(out, 'career:0').rating }, { handle: handleOf(0), career: true })]);
  assert.deepEqual(customColours(out.profiles[0].modparts.bytes, nameHash('COROLLA'), handleOf(0)), {});
});

test('the story can be moved to a stage and back; the stages before it end, the others open again', async () => {
  const save = await openSave(makeProfile(pair, { money: 4200 }), 'TESTER', ids);
  const at3 = changeStage(save, 'TESTER', career, 3, ids);
  const view3 = careerRaces(at3.profiles[0].bytes, career);
  assert.equal(view3.stage, 3);
  assert.equal(careerState(at3.profiles[0].bytes, career).stage, 3);
  // The events that end stages 0, 2 (and the other ones before 3) are won, the later ones are not.
  const endings = career.stages.map((hash) => career.events.find((e) => e[0] === hash)).filter(Boolean);
  const wonEndings = (bytes) => endings.filter(([hash]) => careerState(bytes, { ...career, events: [[hash, 0, 0, 0]] }).won === 1).length;
  assert.equal(wonEndings(at3.profiles[0].bytes), endings.filter((e) => career.stages.indexOf(e[0]) < 3).length);
  // Going back reopens them and writes the same bytes as never having gone there.
  const back = changeStage(at3, 'TESTER', career, 0, ids);
  assert.equal(careerState(back.profiles[0].bytes, career).stage, 0);
  assert.equal(wonEndings(back.profiles[0].bytes), 0);
  assert.equal(back.profiles[0].money, 4200);
  const all = changeStage(save, 'TESTER', career, 6, ids);
  assert.equal(careerState(all.profiles[0].bytes, career).stage, 6);
  assert.throws(() => changeStage(save, 'TESTER', career, 7, ids), { key: 'save.badValue' });
  assert.throws(() => changeStage(save, 'TESTER', career, 1.5, ids), { key: 'save.badValue' });
});

test('races of a stage are won and reopened alone, and the photo goals with them', async () => {
  const save = await openSave(makeProfile(pair), 'TESTER', ids);
  const path = 'TESTER';
  const state = (s) => careerRaces(s.profiles[0].bytes, career);
  const won = (s, stage) => state(s).stages.find((x) => x.stage === stage).races.filter((r) => r.won).length;
  const three = changeRaces(save, path, career, 3, true, ids);
  const stage3 = state(three).stages.find((x) => x.stage === 3);
  assert.equal(won(three, 3), stage3.races.length);
  assert.equal(won(three, 4), 0);
  assert.equal(careerState(three.profiles[0].bytes, career).stage, 0);
  // One race on its own; opening it again leaves the others won.
  const [first, second] = stage3.races;
  const one = changeRaces(three, path, career, [first.hash], false, ids);
  assert.equal(won(one, 3), stage3.races.length - 1);
  assert.ok(!state(one).stages.find((x) => x.stage === 3).races.find((r) => r.hash === first.hash).won);
  assert.ok(state(one).stages.find((x) => x.stage === 3).races.find((r) => r.hash === second.hash).won);
  // Winning it again gives the same state as before.
  const again = changeRaces(one, path, career, [first.hash], true, ids);
  assert.deepEqual(state(again), state(three));
  // Everything done and then opened again, stage by stage, gives a career without wins.
  const photos = changeRaces(save, path, career, 'photos', true, ids);
  assert.equal(state(photos).photos.won, career.photos.length);
  assert.equal(state(changeRaces(photos, path, career, 'photos', false, ids)).photos.won, 0);
  const sweep = [0, 1, 2, 3, 4, 5].reduce((s, stage) => changeRaces(s, path, career, stage, false, ids), finishCareer(save, path, career, ids));
  assert.equal(state(sweep).stages.every((x) => x.races.every((r) => !r.won)), true);
});

test('a backup without GARAGE.DAT or GARAGE2.DAT still shows all 20 slots, and the files are made with the first car in them', async () => {
  const bytes = await makeZip({ TESTER: makeProfile(pair), 'settings.ini': new Uint8Array([35, 10]), 'MODPARTS.DAT': makeModParts([handleOf(0)]) });
  const save = await openSave(bytes, 'saves.zip', ids);
  const { slots } = save.profiles[0];
  assert.equal(slots.length, 5 + 5 + 10 + 20);
  assert.deepEqual(slots.filter((s) => s.group === 'extra2').map((s) => s.slot), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const path = save.profiles[0].path;
  const next = putStockCar(save, path, { group: 'extra2', slot: 2 }, 'RX8', stock.RX8, ids);
  assert.equal(carAt(next, 'extra2:2').carId, 'RX8');
  assert.ok(next.profiles[0].garage.linked && next.profiles[0].garage2.linked);
  const out = await exportSave(next);
  const names = readZip(out).map((e) => e.name);
  assert.ok(names.some((n) => n.endsWith('/GARAGE.DAT')) && names.some((n) => n.endsWith('/GARAGE2.DAT')));
  const again = await openSave(out, 'saves.zip', ids);
  assert.equal(carAt(again, 'extra2:2').carId, 'RX8');
  assert.equal(again.profiles[0].slots.filter((s) => s.group === 'extra' || s.group === 'extra2').length, 15);
  assert.equal(again.profiles[0].slots.find((s) => s.key === 'extra:0').locked, false);
  // The handle of a slot is the one the game gives it, and a plain profile has no such slots.
  assert.equal(view(again.profiles[0].garage2.bytes).getUint32(32 + 2 * 0x7f2 + 4, true), handleOf(12));
  const plain = await openSave(makeProfile(pair), 'TESTER', ids);
  assert.equal(plain.profiles[0].slots.length, 5 + 20);
});

test('a backup without GARAGE.DAT or GARAGE2.DAT still shows all 20 slots, and the files are made with the first car in them', async () => {
  const bytes = await makeZip({ TESTER: makeProfile(pair), 'settings.ini': new Uint8Array([35, 10]), 'MODPARTS.DAT': makeModParts([handleOf(0)]) });
  const save = await openSave(bytes, 'saves.zip', ids);
  const { slots } = save.profiles[0];
  assert.equal(slots.length, 5 + 5 + 10 + 20);
  assert.deepEqual(slots.filter((s) => s.group === 'extra2').map((s) => s.slot), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const path = save.profiles[0].path;
  const next = putStockCar(save, path, { group: 'extra2', slot: 2 }, 'RX8', stock.RX8, ids);
  assert.equal(carAt(next, 'extra2:2').carId, 'RX8');
  assert.ok(next.profiles[0].garage.linked && next.profiles[0].garage2.linked);
  const out = await exportSave(next);
  const names = readZip(out).map((e) => e.name);
  assert.ok(names.some((n) => n.endsWith('/GARAGE.DAT')) && names.some((n) => n.endsWith('/GARAGE2.DAT')));
  const again = await openSave(out, 'saves.zip', ids);
  assert.equal(carAt(again, 'extra2:2').carId, 'RX8');
  assert.equal(again.profiles[0].slots.filter((s) => s.group === 'extra' || s.group === 'extra2').length, 15);
  assert.equal(again.profiles[0].slots.find((s) => s.key === 'extra:0').locked, false);
  // The handle of a slot is the one the game gives it, and a plain profile has no such slots.
  assert.equal(view(again.profiles[0].garage2.bytes).getUint32(32 + 2 * 0x7f2 + 4, true), handleOf(12));
  const plain = await openSave(makeProfile(pair), 'TESTER', ids);
  assert.equal(plain.profiles[0].slots.length, 5 + 20);
});

test('a profile of a backup can be copied under a new name and removed again', async () => {
  const save = await backup(pair);
  const path = save.profiles[0].path;
  const twin = duplicateProfile(save, path, 'TWIN', ids);
  assert.equal(twin.profiles.length, 2);
  assert.equal(twin.profiles[1].name, 'TWIN');
  const out = await exportSave(twin);
  const names = readZip(out).map((e) => e.name);
  for (const file of ['TWIN', 'GARAGE.DAT', 'MODPARTS.DAT']) assert.ok(names.some((n) => n.endsWith(`TWIN/${file}`)), file);
  const again = await openSave(out, 'saves.zip', ids);
  assert.equal(again.profiles.length, 2);
  const copy = again.profiles.find((p) => p.name === 'TWIN');
  assert.ok(copy.garage.linked);
  assert.deepEqual(copy.cars.map((c) => c.carId), save.profiles[0].cars.map((c) => c.carId));
  assert.throws(() => duplicateProfile(save, path, 'tester', ids), { key: 'save.nameTaken' });
  assert.throws(() => duplicateProfile(save, path, 'TOO LONG NAME', ids), { key: 'save.badName' });
  assert.throws(() => duplicateProfile(save, path, '../X', ids), { key: 'save.badName' });
  const gone = deleteProfile(twin, twin.profiles[1].path);
  assert.equal(gone.profiles.length, 1);
  assert.ok(readZip(await exportSave(gone)).every((e) => !e.name.includes('TWIN')));
  assert.throws(() => deleteProfile(save, path), { key: 'save.lastProfile' });
  await assert.rejects(async () => deleteProfile(await openSave(makeProfile(pair), 'TESTER', ids), 'TESTER'), { key: 'save.notBackup' });
});
