// The planner's choices and writing them into a savegame, without the game.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import en from '../src/i18n/en.js';
import { applyDesign, intoSlot, readDesign, writeDesign } from '../src/planner/design.js';
import { DECAL_PLACES, LOOK_SLOTS, openPlanner, SLOT_COUNT, transfer } from '../src/planner/model.js';
import { nearest } from '../src/planner/game/view.js';
import { pickTarget } from '../src/planner/pick.js';
import { cleanSettings, DEFAULT_SETTINGS, randomLook, randomPart, randomPlace } from '../src/planner/random.js';
import { openSave, putLook } from '../src/save/savefile.js';
import { makeProfile } from './synthetic.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'));
const data = read('planner');
const stock = read('stockcars');
const cars = Object.keys(stock);

test('every car offers its stock look and only keys a record can hold', () => {
  for (const carId of cars) {
    const planner = openPlanner(data, stock, carId);
    const items = planner.allItems(planner.stock);
    assert.ok(items.length > 80, carId);
    for (const item of items) {
      const options = planner.options(item, planner.stock);
      assert.ok(options.length > 0, `${carId} ${item.id}`);
      assert.ok(item.slots.every((slot) => slot >= 0 && slot < SLOT_COUNT), item.id);
      assert.ok(planner.current(item, planner.stock), `${carId} ${item.id} has no stock choice`);
    }
    assert.deepEqual(planner.changes(planner.stock), [], carId);
  }
});

test('hatchbacks and SUVs get their own spoilers and mirrors', () => {
  assert.equal(data.cars.PEUGOT106.spoiler, 'SPOILER_HATCH');
  assert.equal(data.cars.HUMMER.spoiler, 'SPOILER_SUV');
  assert.equal(data.cars.HUMMER.mirrors, 'MIRRORS_HUMMER');
  assert.equal(data.cars.MIATA.mirrors, 'MIRRORS_BODY');
  assert.equal(data.cars['240SX'].spoiler, 'SPOILER');
});

test('a widebody brings its doors and goes away again', () => {
  const planner = openPlanner(data, stock, '240SX');
  const item = planner.item('widebody');
  const kits = planner.options(item, planner.stock).filter((o) => o.entry?.w);
  assert.equal(kits.length, 4);
  const wide = planner.choose(item, planner.stock, kits[2].key);
  assert.equal(planner.kitOf(wide), 3);
  for (const slot of [17, 18, 19, 20, 21, 22]) assert.notEqual(wide[slot], planner.stock[slot], `slot ${slot}`);
  assert.notDeepEqual(wide.slice(59, 63), planner.stock.slice(59, 63));
  assert.deepEqual(planner.choose(item, wide, planner.stock[6]), planner.stock);
});

test('vinyl layers keep their colours when they change places', () => {
  const planner = openPlanner(data, stock, 'MIATA');
  const [first, second] = planner.categories.find((c) => c.id === 'vinyls').items;
  let keys = planner.choose(first, planner.stock, planner.options(first)[5].key);
  keys = planner.choose(first.colours[1], keys, planner.options(first.colours[1])[7].key);
  const swapped = planner.swapLayers(keys, 0, 1);
  assert.equal(swapped[second.slots[0]], keys[first.slots[0]]);
  assert.equal(swapped[second.colours[1].slots[0]], keys[first.colours[1].slots[0]]);
  assert.deepEqual(planner.swapLayers(swapped, 0, 1), keys);
});

test('decal places follow the layout', () => {
  const planner = openPlanner(data, stock, '240SX');
  const hood = planner.decalPlace(DECAL_PLACES[0], planner.stock);
  assert.deepEqual(planner.options(hood.layout).map((o) => o.entry.d).sort(), [4, 8]);
  assert.equal(planner.decalPlace(DECAL_PLACES[3], planner.stock).positions.length, 6);
});

test('a look moves to another car by name', () => {
  const from = openPlanner(data, stock, '240SX');
  const to = openPlanner(data, stock, 'SUPRA');
  const pick = (planner, keys, id, name) => planner.choose(planner.item(id), keys, planner.options(planner.item(id)).find((o) => o.name === name).key);
  let keys = pick(from, from.stock, 'frontBumper', 'SNYPER');
  keys = pick(from, keys, 'spoiler', 'BONESAW');
  const moved = transfer(from, keys, to);
  assert.equal(moved.missing, 0);
  assert.equal(to.current(to.item('frontBumper'), moved.keys).name, 'SNYPER');
  assert.equal(moved.keys[12], keys[12]);
});

test('a shared design comes back as it was and lets nothing else through', () => {
  const planner = openPlanner(data, stock, '350Z');
  let keys = [...planner.stock];
  for (const id of ['widebody', 'spoiler', 'rims', 'engine', 'paint']) {
    const item = planner.item(id);
    keys = planner.choose(item, keys, planner.options(item).at(-1).key);
  }
  const text = writeDesign(planner, keys, 'Night car', '  Racer  ');
  const read = readDesign(text, data, stock);
  assert.deepEqual([read.carId, read.name, read.author, read.missing], ['350Z', 'Night car', 'Racer', 0]);
  assert.deepEqual(read.keys, keys);
  assert.ok(!('author' in JSON.parse(writeDesign(planner, keys, 'x', ' '))));

  // A saved car keeps what is not part of its look.
  const saved = [...planner.stock];
  saved[47] = 0;
  const put = applyDesign(saved, read.keys);
  assert.equal(put[47], 0);
  assert.equal(put[12], keys[12]);

  const edit = (change) => JSON.stringify({ ...JSON.parse(text), ...change });
  assert.equal(readDesign(edit({ parts: { 12: 1234 } }), data, stock).missing, 1);
  assert.deepEqual(readDesign(edit({ parts: { 12: 1234 } }), data, stock).keys, planner.stock);
  for (const bad of ['', 'x', '[]', edit({ app: 'other' }), edit({ car: 'toString' }), edit({ parts: { 0: 1 } }), edit({ parts: { 12: -1 } }), edit({ parts: [] }), `${text}${' '.repeat(70000)}`]) {
    assert.equal(readDesign(bad, data, stock), null, bad.slice(0, 40));
  }
});

test('random looks only use what the car offers and survive being shared', () => {
  let seed = 7;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  for (const carId of cars) {
    const planner = openPlanner(data, stock, carId);
    let keys = planner.stock;
    for (const only of [undefined, undefined, 'body', 'wheels', 'paint', 'vinyls', 'decals', 'extras', 'audio', undefined]) {
      keys = randomLook(planner, keys, only, random);
      for (const item of planner.allItems(keys)) assert.ok(planner.current(item, keys), `${carId} ${only} ${item.id}`);
      assert.ok(keys.every((k, slot) => k === planner.stock[slot] || LOOK_SLOTS.includes(slot)), carId);
      const shared = readDesign(writeDesign(planner, keys, 'x'), data, stock);
      assert.equal(shared.missing, 0, carId);
      assert.deepEqual(shared.keys, keys, `${carId} ${only}`);
    }
    assert.notDeepEqual(keys, planner.stock, carId);
  }
});

test('every car offers the rims of its own tyre size', () => {
  for (const carId of cars) {
    const planner = openPlanner(data, stock, carId);
    const styles = planner.options(planner.item('rims')).filter((o) => o.sizes);
    assert.ok(styles.length > 30, carId);
    assert.ok(styles.every((o) => o.sizes.every((s) => s.entry.o === data.cars[carId].rim)), carId);
  }
  // The sizes the game saved on these cars.
  assert.deepEqual([data.cars['350Z'].rim, data.cars.COROLLA.rim, data.cars.MIATA.rim, data.cars.HUMMER.rim], [26, 24, 23, 34]);
});

test('writing a look changes only the keys of that car', async () => {
  const bytes = makeProfile([{ group: 'career', slot: 0, carId: 'MIATA' }, { group: 'myCars', slot: 1, carId: '240SX' }]);
  const save = await openSave(bytes, 'TESTER', cars);
  const planner = openPlanner(data, stock, 'MIATA');
  const paint = planner.item('paint');
  const keys = planner.choose(paint, planner.stock, planner.options(paint)[3].key);
  const next = putLook(save, 'TESTER', save.profiles[0].cars.find((c) => c.key === 'career:0'), keys, {}, cars);
  const written = next.profiles[0].cars.find((c) => c.key === 'career:0');
  assert.deepEqual(written.keys, keys);
  assert.deepEqual(next.profiles[0].cars.find((c) => c.key === 'myCars:1').keys, save.profiles[0].cars.find((c) => c.key === 'myCars:1').keys);
  assert.equal(next.profiles[0].slots.find((s) => s.key === 'career:0').unlocked, false);

  const added = putLook(next, 'TESTER', { group: 'myCars', slot: 3, carId: 'SUPRA', stock: stock.SUPRA }, stock.SUPRA.keys, { unlock: true }, cars);
  assert.equal(added.profiles[0].cars.find((c) => c.key === 'myCars:3').carId, 'SUPRA');
  assert.throws(() => putLook(next, 'TESTER', written, keys.slice(1), {}, cars), { key: 'save.badValue' });
});

test('a garage slot gets the look: onto the same model, else onto a new car', async () => {
  const bytes = makeProfile([{ group: 'career', slot: 0, carId: 'MIATA' }, { group: 'myCars', slot: 1, carId: '240SX' }]);
  const save = await openSave(bytes, 'TESTER', cars);
  const slot = (from, key) => from.profiles[0].slots.find((s) => s.key === key);
  const planner = openPlanner(data, stock, 'MIATA');
  const paint = planner.item('paint');
  const keys = planner.choose(paint, planner.stock, planner.options(paint)[3].key);
  // A slot of the record that is no part of a look: the car keeps it, a new car has the dealer's.
  const other = 23;
  const marked = [...keys];
  marked[other] = 12345;

  const same = intoSlot(slot(save, 'career:0'), 'MIATA', planner.stock, marked);
  assert.equal(same.target.key, 'career:0');
  assert.equal(same.keys[other], slot(save, 'career:0').car.keys[other]);
  assert.equal(same.keys[paint.slots[0]], keys[paint.slots[0]]);

  for (const key of ['myCars:1', 'myCars:4', 'career:2']) {
    const fresh = intoSlot(slot(save, key), 'MIATA', planner.stock, marked);
    assert.equal(fresh.target.key, undefined);
    assert.equal(fresh.keys[other], planner.stock[other]);
    const next = putLook(save, 'TESTER', { ...fresh.target, stock: stock.MIATA }, fresh.keys, {}, cars);
    assert.equal(slot(next, key).car.carId, 'MIATA');
    assert.deepEqual(slot(next, key).car.keys, fresh.keys);
    assert.deepEqual(slot(next, 'career:0').car.keys, slot(save, 'career:0').car.keys);
  }
});

test('decals can all be taken off at once; everything else stays', () => {
  const planner = openPlanner(data, stock, 'MIATA');
  assert.equal(planner.hasDecals(planner.stock), false);
  const keys = randomLook(planner, planner.stock, undefined, () => 0.4);
  const spot = planner.decalPlace(DECAL_PLACES[3], keys).positions[0];
  const worn = planner.choose(spot, keys, planner.options(spot)[1].key);
  assert.equal(planner.hasDecals(worn), true);
  const bare = planner.clearDecals(worn);
  assert.equal(planner.hasDecals(bare), false);
  assert.ok(bare.every((k, i) => (i >= 97 && i < 153 ? k === 0 : k === worn[i])));
});

test('one item, layer or decal position can be thrown on its own', () => {
  let n = 0;
  const random = () => ((n = (n * 31 + 17) % 101) / 101);
  const changed = (a, b) => a.flatMap((k, i) => (k === b[i] ? [] : [i]));
  for (const carId of cars) {
    const planner = openPlanner(data, stock, carId);
    const layer = planner.item('vinyl2');
    const spot = planner.decalPlace(DECAL_PLACES[3], planner.stock).positions[1];
    for (const item of [planner.item('spoiler'), planner.item('rims'), layer, spot]) {
      const keys = randomPart(planner, planner.stock, item, random);
      const own = [item, ...(item.colours ?? [])].flatMap((i) => i.slots);
      assert.ok(changed(keys, planner.stock).length > 0, `${carId} ${item.id}`);
      assert.ok(changed(keys, planner.stock).every((slot) => own.includes(slot)), `${carId} ${item.id}`);
      assert.ok(own.every((slot) => planner.allows(slot, keys[slot])), `${carId} ${item.id}`);
    }
    const placed = randomPlace(planner, planner.stock, DECAL_PLACES[3], random);
    assert.ok(changed(placed, planner.stock).every((slot) => planner.allows(slot, placed[slot])), carId);
  }
  const planner = openPlanner(data, stock, 'MIATA');
  assert.ok(planner.hasDecals(randomLook(planner, planner.stock, undefined, () => 0.1)), 'the whole car gets decals too');
});

test('the settings decide what a throw of the whole car does', () => {
  let n = 0;
  const random = () => ((n = (n * 31 + 17) % 101) / 101);
  const planner = openPlanner(data, stock, '350Z');
  const throwWith = (change) => randomLook(planner, planner.stock, undefined, random, { ...DEFAULT_SETTINGS, ...change });
  const paintSlots = planner.categories.find((c) => c.id === 'paint').items.flatMap((i) => i.slots);
  const painted = throwWith({ areas: ['paint'], carbon: false });
  assert.ok(painted.every((k, i) => k === planner.stock[i] || paintSlots.includes(i)));
  assert.ok([93, 94, 95, 96].every((slot) => painted[slot] === planner.stock[slot]));
  for (let i = 0; i < 20; i++) {
    const three = throwWith({ areas: ['vinyls'], layers: 3 });
    assert.deepEqual([64, 65, 66, 67].map((slot) => three[slot] !== 0), [true, true, true, false]);
    assert.ok(planner.kitOf(throwWith({ areas: ['body'], widebody: 'always' })) > 0);
    assert.equal(planner.kitOf(throwWith({ areas: ['body'], widebody: 'never' })), 0);
  }
  assert.ok(!planner.hasDecals(throwWith({ areas: ['decals'], decals: 'none' })), 'no decals when none are wanted');
  const front = planner.item('frontBumper').slots[0];
  for (let i = 0; i < 20; i++) assert.equal(throwWith({ areas: ['body'], off: ['frontBumper'] })[front], planner.stock[front], 'a part left out stays');
  const hooded = randomPlace(planner, planner.stock, DECAL_PLACES[0], random, 1);
  const rethrown = randomLook(planner, hooded, undefined, random, { ...DEFAULT_SETTINGS, areas: ['decals'], decals: 'none', off: ['decal-hood'] });
  assert.deepEqual(rethrown, hooded, 'decals of a place left out stay');
  assert.deepEqual(throwWith({ areas: [] }), planner.stock);
  assert.deepEqual(cleanSettings({ areas: ['paint', 'x'], layers: 9, carbon: 'ja' }), { ...DEFAULT_SETTINGS, areas: ['paint'] });
});

test('a click on the car finds the nearest part and its choices', () => {
  const triangle = (x, extra) => ({ position: new Float32Array([x, -1, -1, x, 1, -1, x, 0, 1]), ...extra });
  const hit = nearest([triangle(0, { role: 'skin' }), triangle(1, { tag: 'frontBumper', role: 'skin' })], [5, 0, 0], [-1, 0, 0]);
  assert.equal(hit.tag, 'frontBumper');
  assert.equal(nearest([triangle(0)], [5, 3, 0], [-1, 0, 0]), null);
  const planner = openPlanner(data, stock, '350Z');
  assert.deepEqual(pickTarget(planner, hit, 'body', null), { category: 'body', itemId: 'frontBumper' });
  assert.deepEqual(pickTarget(planner, hit, 'paint', null), { category: 'paint', itemId: 'paint' });
  assert.deepEqual(pickTarget(planner, { role: 'skin' }, 'vinyls', 'vinyl2:1'), { category: 'vinyls', itemId: 'vinyl2:1' });
  assert.deepEqual(pickTarget(planner, { role: 'skin' }, 'body', null), { category: 'vinyls', itemId: 'vinyl0:picture' });
  assert.deepEqual(pickTarget(planner, { tag: 'rims', role: 'rim' }, 'body', null), { category: 'wheels', itemId: 'rims' });
  assert.deepEqual(pickTarget(planner, { tag: 'decals', place: 'hood', spot: 3 }, 'body', null), { category: 'decals', itemId: 'hood:3' });
  assert.equal(pickTarget(planner, { role: null }, 'body', null), null);
});

test('every category, item and kind of choice has a name', () => {
  for (const carId of cars) {
    const planner = openPlanner(data, stock, carId);
    for (const category of planner.categories) assert.ok(`planner.category.${category.id}` in en, category.id);
    for (const item of planner.allItems(planner.stock)) {
      if (!/^(vinyl|decal|audio\d)/.test(item.id)) assert.ok(`planner.item.${item.id}` in en, item.id);
      for (const option of planner.options(item)) {
        if (option.name === null) continue;
        if (item.source?.vinyl) assert.ok(`planner.vinyl.${option.group}` in en, option.group);
        else if (option.group) assert.ok(`planner.finish.${option.group}` in en, option.group);
      }
    }
  }
  for (const place of DECAL_PLACES) assert.ok(`planner.place.${place.id}` in en, place.id);
});
