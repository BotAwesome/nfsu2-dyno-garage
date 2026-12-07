// What the player drops in: a single profile file (PC) or a backup ZIP (nfsu2.xyz).
import {
  checkProfile, editProfile, garageSlots, GROUPS, isGarageFile, isProfile, PROFILE_SIZE, profileName, readCars, readGarageCars,
  isGarageFile1, isGarageFile2, readGarageSlot, readMoney, readSlot, SaveError, writeCar, writeGarageCar, writeMoney,
} from './profile.js';
import { completeCareer, showShops } from './career.js';
import { allOwned, nameHash } from './records.js';
import { dropCar, handleName, putCar, recordOf, unlockCar } from './slots.js';
import { customCars, isLinked, isModParts, isWebBackup, linkGarage, linkModParts, writeCustomCar } from './web.js';
import { isZip, readZip, unpack, writeZip } from './zip.js';

// A backup of the browser game also holds every screenshot and magazine shot: 1 to 3 MB each.
const MAX_UPLOAD = 512 * 1024 * 1024;

/** Every slot of the garage, filled or free, in the order career 1-5, 6-10, 11-20, My Cars. */
function listSlots(bytes, garage, garage2, cars) {
  const files = { profile: bytes, garage: garage?.bytes, garage2: garage2?.bytes };
  const slot = (group, i, state) => {
    const key = `${group}:${i}`;
    const car = cars.find((c) => c.key === key) ?? null;
    const unlocked = car !== null && group !== 'myCars' && allOwned(recordOf(files, group, i));
    return { key, group, slot: i, locked: state.locked, car, unlocked };
  };
  const block = (group) => Array.from({ length: GROUPS[group].count }, (_, i) => slot(group, i, readSlot(bytes, group, i)));
  const extra = garage?.linked ? Array.from({ length: garageSlots(garage.bytes) }, (_, i) => slot('extra', i, readGarageSlot(garage.bytes, i))) : [];
  const extra2 = garage2?.linked ? Array.from({ length: garageSlots(garage2.bytes) }, (_, i) => slot('extra2', i, readGarageSlot(garage2.bytes, i))) : [];
  return [...block('career'), ...extra, ...extra2, ...block('myCars')];
}

// Stock part keys of the custom cars of nfsu2.xyz by car name, set by the app (data/custom.js).
let customStock = {};
/** `stock`: { [custom car]: { keys, base: name of the car it is built on, record: that car's entry of data/stockcars.json } }. */
export const registerCustomCars = (stock) => { customStock = stock; };

/**
 * A car the profile holds as its base car is a custom car when MODPARTS.DAT says so: it then has the custom car's
 * name and part keys (its stock ones, with the changed parts of MODPARTS.DAT on top) and is read only here.
 */
function withCustom(cars, mods) {
  const byHash = new Map(Object.keys(customStock).map((id) => [nameHash(id), id]));
  return cars.map((car) => {
    const found = mods(car.group)?.get(nameHash(handleName(car.group, car.slot)));
    const id = found && byHash.get(found.car);
    if (!id || nameHash(car.carId ?? '') !== found.base) return car;
    const keys = customStock[id].keys.slice();
    for (const [slot, key] of found.overrides) if (slot < keys.length && key) keys[slot] = key;
    return { ...car, carId: id, keys, custom: { base: car.carId, recordKeys: car.keys } };
  });
}

/**
 * One profile with the files beside it: { path, bytes, garage?, garage2?: { path, bytes, linked }, modparts?, modparts2?: { path, bytes } }.
 * GARAGE2.DAT and MODPARTS2.DAT are slots 11-20 of nfsu2.xyz.
 */
function describe(files, carIds) {
  const { path, bytes, garage, garage2, modparts, modparts2 } = files;
  checkProfile(bytes);
  // A GARAGE.DAT of other cars is not the browser game's garage any more: leave its cars alone.
  const plain = [...readCars(bytes, carIds), ...(garage?.linked ? readGarageCars(garage.bytes, carIds) : []), ...(garage2?.linked ? readGarageCars(garage2.bytes, carIds) : [])];
  const mine = customCars(modparts?.bytes);
  const second = customCars(modparts2?.bytes);
  const cars = withCustom(plain, (group) => (group === 'extra2' ? second : mine));
  return {
    changed: false, garageChanged: false, garage2Changed: false, modpartsChanged: false, modparts2Changed: false,
    ...files,
    garage, garage2, modparts, modparts2,
    name: profileName(bytes) || path.split('/').pop(),
    money: readMoney(bytes),
    cars,
    slots: listSlots(bytes, garage, garage2, cars),
  };
}

export async function openSave(bytes, fileName, carIds) {
  if (bytes.length > MAX_UPLOAD) throw new SaveError('save.tooLarge');
  if (isProfile(bytes)) return { type: 'profile', fileName, entries: null, profiles: [describe({ path: fileName, bytes, garage: null, modparts: null }, carIds)] };
  if (!isZip(bytes)) throw new SaveError('save.notProfile');
  const entries = readZip(bytes);
  const profiles = [];
  for (const entry of entries) {
    // Profiles sit in the folder of the same name; other files of the backup are left alone.
    if (entry.size !== PROFILE_SIZE) continue;
    const content = await unpack(entry);
    if (!isProfile(content)) continue;
    const folder = entry.name.slice(0, entry.name.lastIndexOf('/') + 1);
    const beside = async (name, valid) => {
      const found = entries.find((e) => e.name === `${folder}${name}`);
      const data = found ? await unpack(found) : null;
      return data && valid(data) ? { path: found.name, bytes: data } : null;
    };
    const garage = await beside('GARAGE.DAT', isGarageFile1);
    const garage2 = await beside('GARAGE2.DAT', isGarageFile2);
    const modparts = await beside('MODPARTS.DAT', isModParts);
    const modparts2 = await beside('MODPARTS2.DAT', isModParts);
    const bound = (g) => g && { ...g, linked: isLinked(g.bytes, content) };
    profiles.push(describe({ path: entry.name, bytes: content, garage: bound(garage), garage2: bound(garage2), modparts, modparts2 }, carIds));
  }
  if (!profiles.length) throw new SaveError('save.noProfile');
  return { type: 'zip', fileName, entries, profiles, web: isWebBackup(entries.map((e) => e.name)) };
}

/**
 * Applies a change to one profile and keeps the files beside it bound to it. `change` gets
 * { profile, garage } bytes and returns them, with `gone`/`instead` when a car was replaced.
 */
function apply(save, path, change, carIds) {
  const profiles = save.profiles.map((p) => {
    if (p.path !== path) return p;
    const next = change({ profile: p.bytes, garage: p.garage?.linked ? p.garage.bytes : null, garage2: p.garage2?.linked ? p.garage2.bytes : null });
    const bytes = next.profile;
    const changed = bytes !== p.bytes;
    let { garage, garage2, modparts, modparts2, garageChanged, garage2Changed, modpartsChanged, modparts2Changed } = p;
    if (garage?.linked) {
      const linked = changed || next.gone ? linkGarage(next.garage, bytes, next.gone, next.instead) : next.garage;
      if (linked !== garage.bytes) {
        garage = { ...garage, bytes: linked };
        garageChanged = true;
      }
    }
    if (garage2?.linked) {
      const linked = changed || next.gone ? linkGarage(next.garage2, bytes, next.gone, next.instead) : next.garage2;
      if (linked !== garage2.bytes) {
        garage2 = { ...garage2, bytes: linked };
        garage2Changed = true;
      }
    }
    if (modparts && (changed || next.gone)) {
      modparts = { ...modparts, bytes: linkModParts(modparts.bytes, bytes, next.gone ? [next.gone] : []) };
      modpartsChanged = true;
    }
    if (modparts2 && (changed || next.gone)) {
      modparts2 = { ...modparts2, bytes: linkModParts(modparts2.bytes, bytes, next.gone ? [next.gone] : []) };
      modparts2Changed = true;
    }
    return describe({ path, bytes, garage, garage2, modparts, modparts2, changed: p.changed || changed, garageChanged, garage2Changed, modpartsChanged, modparts2Changed }, carIds);
  });
  return { ...save, profiles };
}

/** Writes changes of one car and returns the updated save; the opened one stays as it was. */
export function changeCar(save, path, car, changes, carIds) {
  if (car.custom && changes.keys) throw new SaveError('save.customCar');
  return apply(save, path, (files) => {
    if (!car.group.startsWith('extra')) return { ...files, profile: writeCar(files.profile, car, changes) };
    const name = car.group === 'extra2' ? 'garage2' : 'garage';
    if (!files[name]) throw new SaveError('save.noCar');
    return { ...files, [name]: writeGarageCar(files[name], car, changes) };
  }, carIds);
}

/** Puts a new stock car into a slot ({ group, slot }). `stock` is its entry of data/stockcars.json. */
export const putStockCar = (save, path, { group, slot }, carId, stock, carIds) =>
  apply(save, path, (files) => putCar(files, group, slot, carId, stock), carIds);

/**
 * Gives a saved car a planned look (its 170 part keys); with `unlock` its parts also count as bought.
 * `target` is a car of the save, or { group, slot, carId, stock } to put a new car into that slot first.
 */
/** Puts a custom car's look into a slot: the base car as the profile's car, the rest in MODPARTS.DAT. */
function putCustomLook(save, path, target, keys, carIds) {
  const custom = customStock[target.carId];
  const slot = save.profiles.find((p) => p.path === path).cars.find((c) => c.key === `${target.group}:${target.slot}`);
  let next = save;
  if (!(slot?.custom && slot.carId === target.carId)) next = putStockCar(next, path, target, custom.base, custom.record, carIds);
  const field = target.group === 'extra2' ? 'modparts2' : 'modparts';
  const profile = next.profiles.find((p) => p.path === path);
  if (!profile[field]) throw new SaveError('save.customCar');
  const bytes = writeCustomCar(profile[field].bytes, nameHash(handleName(target.group, target.slot)), { car: nameHash(target.carId), base: nameHash(custom.base), keys, stock: custom.keys, record: recordOf({ profile: profile.bytes, garage: profile.garage?.bytes, garage2: profile.garage2?.bytes }, target.group, target.slot) });
  const profiles = next.profiles.map((p) => (p.path !== path ? p : describe({ ...p, [field]: { ...p[field], bytes }, [`${field}Changed`]: true }, carIds)));
  return { ...next, profiles };
}

export function putLook(save, path, target, keys, { unlock = false } = {}, carIds) {
  if (customStock[target.carId]) return putCustomLook(save, path, target, keys, carIds);
  let next = save;
  if (target.stock) next = putStockCar(next, path, target, target.carId, target.stock, carIds);
  const car = next.profiles.find((p) => p.path === path).cars.find((c) => c.key === `${target.group}:${target.slot}`);
  if (!car) throw new SaveError('save.noCar');
  next = changeCar(next, path, car, { keys }, carIds);
  return unlock && car.group !== 'myCars' ? unlockParts(next, path, [car], carIds) : next;
}

export const removeCar = (save, path, { group, slot }, carIds) => apply(save, path, (files) => dropCar(files, group, slot), carIds);

/** Marks all parts as bought for the cars in the given slots ({ group, slot }). */
export const unlockParts = (save, path, slots, carIds) =>
  apply(save, path, (files) => slots.reduce((next, { group, slot }) => unlockCar(next, group, slot), files), carIds);

const onProfile = (save, path, change, carIds) => apply(save, path, (files) => ({ ...files, profile: editProfile(files.profile, change) }), carIds);

/** Shows the earned shops on the map; `career` is data/career.json. */
export const revealShops = (save, path, career, carIds) => onProfile(save, path, (bytes) => showShops(bytes, career), carIds);

/** Completes the whole career. */
export const finishCareer = (save, path, career, carIds) => onProfile(save, path, (bytes) => completeCareer(bytes, career), carIds);

export const setMoney = (save, path, money, carIds) => apply(save, path, (files) => ({ ...files, profile: writeMoney(files.profile, money) }), carIds);

/** Binds a GARAGE.DAT that belongs to other cars to this profile again, so the browser game loads it. */
export function relinkGarage(save, path, carIds) {
  const profiles = save.profiles.map((p) => {
    if (p.path !== path || !p.garage || p.garage.linked) return p;
    const garage = { ...p.garage, bytes: linkGarage(p.garage.bytes, p.bytes), linked: true };
    const garage2 = p.garage2 && !p.garage2.linked ? { ...p.garage2, bytes: linkGarage(p.garage2.bytes, p.bytes), linked: true } : p.garage2;
    return describe({ path, bytes: p.bytes, garage, garage2, modparts: p.modparts, modparts2: p.modparts2, changed: p.changed, garageChanged: true, garage2Changed: p.garage2Changed || garage2 !== p.garage2, modpartsChanged: p.modpartsChanged, modparts2Changed: p.modparts2Changed }, carIds);
  });
  return { ...save, profiles };
}

/** The file to hand back to the player, in the same format as the one opened. */
export async function exportSave(save) {
  if (save.type === 'profile') return save.profiles[0].bytes;
  const replaced = new Map();
  for (const p of save.profiles) {
    if (p.changed) replaced.set(p.path, p.bytes);
    if (p.garageChanged) replaced.set(p.garage.path, p.garage.bytes);
    if (p.garage2Changed) replaced.set(p.garage2.path, p.garage2.bytes);
    if (p.modpartsChanged) replaced.set(p.modparts.path, p.modparts.bytes);
    if (p.modparts2Changed) replaced.set(p.modparts2.path, p.modparts2.bytes);
  }
  return writeZip(save.entries, replaced);
}
