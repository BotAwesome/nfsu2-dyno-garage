// What the player drops in: a single profile file (PC) or a backup ZIP (nfsu2.xyz).
import {
  checkProfile, editProfile, garageSlots, GROUPS, isGarageFile, isProfile, PROFILE_SIZE, profileName, readCars, readGarageCars,
  readGarageSlot, readMoney, readSlot, SaveError, writeCar, writeGarageCar, writeMoney,
} from './profile.js';
import { completeCareer, showShops } from './career.js';
import { allOwned } from './records.js';
import { dropCar, putCar, recordOf, unlockCar } from './slots.js';
import { isLinked, isModParts, linkGarage, linkModParts } from './web.js';
import { isZip, readZip, unpack, writeZip } from './zip.js';

// A backup of the browser game also holds every screenshot and magazine shot: 1 to 3 MB each.
const MAX_UPLOAD = 512 * 1024 * 1024;

/** Every slot of the garage, filled or free, in the order career 1-5, 6-10, My Cars. */
function listSlots(bytes, garage, cars) {
  const files = { profile: bytes, garage: garage?.bytes };
  const slot = (group, i, state) => {
    const key = `${group}:${i}`;
    const car = cars.find((c) => c.key === key) ?? null;
    const unlocked = car !== null && group !== 'myCars' && allOwned(recordOf(files, group, i));
    return { key, group, slot: i, locked: state.locked, car, unlocked };
  };
  const block = (group) => Array.from({ length: GROUPS[group].count }, (_, i) => slot(group, i, readSlot(bytes, group, i)));
  const extra = garage?.linked ? Array.from({ length: garageSlots(garage.bytes) }, (_, i) => slot('extra', i, readGarageSlot(garage.bytes, i))) : [];
  return [...block('career'), ...extra, ...block('myCars')];
}

/** One profile with the files beside it: { path, bytes, garage?: { path, bytes, linked }, modparts?: { path, bytes } }. */
function describe(files, carIds) {
  const { path, bytes, garage, modparts } = files;
  checkProfile(bytes);
  // A GARAGE.DAT of other cars is not the browser game's garage any more: leave its cars alone.
  const cars = [...readCars(bytes, carIds), ...(garage?.linked ? readGarageCars(garage.bytes, carIds) : [])];
  return {
    changed: false, garageChanged: false, modpartsChanged: false,
    ...files,
    garage, modparts,
    name: profileName(bytes) || path.split('/').pop(),
    money: readMoney(bytes),
    cars,
    slots: listSlots(bytes, garage, cars),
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
    const garage = await beside('GARAGE.DAT', isGarageFile);
    const modparts = await beside('MODPARTS.DAT', isModParts);
    profiles.push(describe({ path: entry.name, bytes: content, garage: garage && { ...garage, linked: isLinked(garage.bytes, content) }, modparts }, carIds));
  }
  if (!profiles.length) throw new SaveError('save.noProfile');
  return { type: 'zip', fileName, entries, profiles };
}

/**
 * Applies a change to one profile and keeps the files beside it bound to it. `change` gets
 * { profile, garage } bytes and returns them, with `gone`/`instead` when a car was replaced.
 */
function apply(save, path, change, carIds) {
  const profiles = save.profiles.map((p) => {
    if (p.path !== path) return p;
    const next = change({ profile: p.bytes, garage: p.garage?.linked ? p.garage.bytes : null });
    const bytes = next.profile;
    const changed = bytes !== p.bytes;
    let { garage, modparts, garageChanged, modpartsChanged } = p;
    if (garage?.linked) {
      const linked = changed || next.gone ? linkGarage(next.garage, bytes, next.gone, next.instead) : next.garage;
      if (linked !== garage.bytes) {
        garage = { ...garage, bytes: linked };
        garageChanged = true;
      }
    }
    if (modparts && (changed || next.gone)) {
      modparts = { ...modparts, bytes: linkModParts(modparts.bytes, bytes, next.gone ? [next.gone] : []) };
      modpartsChanged = true;
    }
    return describe({ path, bytes, garage, modparts, changed: p.changed || changed, garageChanged, modpartsChanged }, carIds);
  });
  return { ...save, profiles };
}

/** Writes changes of one car and returns the updated save; the opened one stays as it was. */
export function changeCar(save, path, car, changes, carIds) {
  return apply(save, path, (files) => {
    if (car.group !== 'extra') return { ...files, profile: writeCar(files.profile, car, changes) };
    if (!files.garage) throw new SaveError('save.noCar');
    return { ...files, garage: writeGarageCar(files.garage, car, changes) };
  }, carIds);
}

/** Puts a new stock car into a slot ({ group, slot }). `stock` is its entry of data/stockcars.json. */
export const putStockCar = (save, path, { group, slot }, carId, stock, carIds) =>
  apply(save, path, (files) => putCar(files, group, slot, carId, stock), carIds);

/**
 * Gives a saved car a planned look (its 170 part keys); with `unlock` its parts also count as bought.
 * `target` is a car of the save, or { group, slot, carId, stock } to put a new car into that slot first.
 */
export function putLook(save, path, target, keys, { unlock = false } = {}, carIds) {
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
    return describe({ path, bytes: p.bytes, garage, modparts: p.modparts, changed: p.changed, garageChanged: true, modpartsChanged: p.modpartsChanged }, carIds);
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
    if (p.modpartsChanged) replaced.set(p.modparts.path, p.modparts.bytes);
  }
  return writeZip(save.entries, replaced);
}
