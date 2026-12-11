// What the player drops in: a single profile file (PC) or a backup ZIP (nfsu2.xyz).
import {
  checkProfile, editProfile, GARAGE_SLOTS, garageSlots, GROUPS, isGarageFile, isProfile, PROFILE_SIZE, profileName, readCars, readGarageCars,
  isGarageFile1, isGarageFile2, newGarageFile, readGarageSlot, readMoney, readSlot, renameProfile, SaveError, writeCar, writeGarageCar, writeMoney,
} from './profile.js';
import { completeCareer, setRaces, setStage, showShops } from './career.js';
import { allOwned, nameHash } from './records.js';
import { copyCar as copyInto, dropCar, handleName, putCar, recordOf, swapCars as swapSlots, unlockCar } from './slots.js';
import { customCars, customColours, isLinked, isModParts, isWebBackup, linkGarage, linkModParts, mergeColours, modParts, newModParts, writeCustomCar, writeModParts, writeOwnColours } from './web.js';
import { isZip, newEntry, readZip, unpack, writeZip } from './zip.js';

// A backup of the browser game also holds every screenshot and magazine shot: 1 to 3 MB each.
const MAX_UPLOAD = 512 * 1024 * 1024;

/** Every slot of the garage, filled or free, in the order career 1-5, 6-10, 11-20, My Cars. */
function listSlots(bytes, garage, garage2, cars, web) {
  const files = { profile: bytes, garage: garage?.bytes, garage2: garage2?.bytes };
  const slot = (group, i, state) => {
    const key = `${group}:${i}`;
    const car = cars.find((c) => c.key === key) ?? null;
    const unlocked = car !== null && group !== 'myCars' && allOwned(recordOf(files, group, i));
    return { key, group, slot: i, locked: state.locked, car, unlocked };
  };
  const block = (group) => Array.from({ length: GROUPS[group].count }, (_, i) => slot(group, i, readSlot(bytes, group, i)));
  // A backup of nfsu2.xyz has all 20 slots: the files of the missing ones are made when a car goes into them.
  const more = (group, file) => {
    if (file?.linked) return Array.from({ length: garageSlots(file.bytes) }, (_, i) => slot(group, i, readGarageSlot(file.bytes, i)));
    return !file && web ? Array.from({ length: GARAGE_SLOTS[group] }, (_, i) => slot(group, i, { locked: false })) : [];
  };
  const extra = more('extra', garage);
  const extra2 = more('extra2', garage2);
  return [...block('career'), ...extra, ...extra2, ...block('myCars')];
}

// Stock part keys of the custom cars of nfsu2.xyz by car name, set by the app (data/custom.js).
let customStock = {};
/** `stock`: { [custom car]: { keys, base: name of the car it is built on, record: that car's entry of data/stockcars.json } }. */
export const registerCustomCars = (stock) => { customStock = stock; };

// Parts of mods (nfsu2.xyz's Underground 1 vinyls and spoilers): key -> the key the profile's record holds instead.
let standInOf = new Map();
/** `parts`: [[key, standIn], ...], set by the app (data/custom.js). */
export const registerModParts = (parts) => { standInOf = new Map(parts); };

/**
 * A car's keys with its mod parts of MODPARTS.DAT on top (only those written for its record as it is). A custom car's
 * entries name its base car, as the record does (backup of 2026-12-11).
 */
function withModParts(cars, files) {
  return cars.map((car) => {
    const file = files[car.group === 'extra2' ? 'modparts2' : 'modparts'];
    if (!file) return car;
    const record = recordOf({ profile: files.bytes, garage: files.garage?.bytes, garage2: files.garage2?.bytes }, car.group, car.slot);
    const found = record ? modParts(file.bytes, car.hash, nameHash(handleName(car.group, car.slot)), record) : [];
    if (!found.length) return car;
    const keys = car.keys.slice();
    const held = car.custom ? car.custom.recordKeys : car.keys;
    for (const [slot, key, standIn] of found) if (slot < keys.length && held[slot] === standIn && keys[slot] === standIn) keys[slot] = key;
    return { ...car, keys };
  });
}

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
  const { path, bytes, garage, garage2, modparts, modparts2, web } = files;
  checkProfile(bytes);
  // A GARAGE.DAT of other cars is not the browser game's garage any more: leave its cars alone.
  const plain = [...readCars(bytes, carIds), ...(garage?.linked ? readGarageCars(garage.bytes, carIds) : []), ...(garage2?.linked ? readGarageCars(garage2.bytes, carIds) : [])];
  const mine = customCars(modparts?.bytes);
  const second = customCars(modparts2?.bytes);
  const cars = withModParts(withCustom(plain, (group) => (group === 'extra2' ? second : mine)), files);
  return {
    changed: false, garageChanged: false, garage2Changed: false, modpartsChanged: false, modparts2Changed: false,
    ...files,
    garage, garage2, modparts, modparts2,
    name: profileName(bytes) || path.split('/').pop(),
    money: readMoney(bytes),
    cars,
    slots: listSlots(bytes, garage, garage2, cars, web),
  };
}

export async function openSave(bytes, fileName, carIds) {
  if (bytes.length > MAX_UPLOAD) throw new SaveError('save.tooLarge');
  if (isProfile(bytes)) return { type: 'profile', fileName, entries: null, profiles: [describe({ path: fileName, bytes, garage: null, modparts: null }, carIds)] };
  if (!isZip(bytes)) throw new SaveError('save.notProfile');
  const entries = readZip(bytes);
  const web = isWebBackup(entries.map((e) => e.name));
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
    profiles.push(describe({ path: entry.name, bytes: content, garage: bound(garage), garage2: bound(garage2), modparts, modparts2, web }, carIds));
  }
  if (!profiles.length) throw new SaveError('save.noProfile');
  return { type: 'zip', fileName, entries, profiles, web };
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

/**
 * Slots 6-20 of a backup from nfsu2.xyz that has no GARAGE.DAT / GARAGE2.DAT yet: both files are made, with
 * free open slots and bound to the profile, as new files of the backup.
 */
function withGarageFiles(save, path, group, carIds) {
  const profile = profileOf(save, path);
  const second = group === 'extra2' && profile.modparts && !profile.modparts2;
  if (!save.web || !(group in GARAGE_SLOTS) || (profile.garage && profile.garage2 && !second)) return save;
  const folder = path.slice(0, path.lastIndexOf('/') + 1);
  const time = save.entries.find((e) => e.name === path)?.time ?? 0;
  const entries = [...save.entries];
  const made = {};
  for (const [kind, field, file] of [['extra', 'garage', 'GARAGE.DAT'], ['extra2', 'garage2', 'GARAGE2.DAT']]) {
    if (profile[field]) continue;
    const handles = Array.from({ length: GARAGE_SLOTS[kind] }, (_, i) => nameHash(handleName(kind, i)));
    const bytes = linkGarage(newGarageFile(kind, handles), profile.bytes);
    entries.push(newEntry(`${folder}${file}`, bytes, time));
    made[field] = { path: `${folder}${file}`, bytes, linked: true };
    made[`${field}Changed`] = true;
  }
  // Slots 11-20 keep their UG1 parts and own colours in a MODPARTS2.DAT of their own.
  if (second) {
    const bytes = newModParts(profile.modparts.bytes);
    entries.push(newEntry(`${folder}MODPARTS2.DAT`, bytes, time));
    made.modparts2 = { path: `${folder}MODPARTS2.DAT`, bytes };
    made.modparts2Changed = true;
  }
  const profiles = save.profiles.map((p) => (p.path !== path ? p : describe({ ...p, ...made }, carIds)));
  return { ...save, entries, profiles };
}

/** Puts a new stock car into a slot ({ group, slot }). `stock` is its entry of data/stockcars.json. */
export const putStockCar = (save, path, { group, slot }, carId, stock, carIds) =>
  apply(withGarageFiles(save, path, group, carIds), path, (files) => putCar(files, group, slot, carId, stock), carIds);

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
  // Mod parts (UG1 vinyls) are entries of their own for the base car, not changed parts of the custom car.
  const parts = keys.flatMap((key, slot) => (standInOf.has(key) ? [[slot, key, standInOf.get(key)]] : []));
  const ownKeys = keys.map((key) => (standInOf.has(key) ? standInOf.get(key) : key));
  const bytes = writeCustomCar(profile[field].bytes, nameHash(handleName(target.group, target.slot)), { car: nameHash(target.carId), base: nameHash(custom.base), keys: ownKeys, stock: custom.keys, record: recordOf({ profile: profile.bytes, garage: profile.garage?.bytes, garage2: profile.garage2?.bytes }, target.group, target.slot) });
  const profiles = next.profiles.map((p) => (p.path !== path ? p : describe({ ...p, [field]: { ...p[field], bytes }, [`${field}Changed`]: true }, carIds)));
  return putModParts({ ...next, profiles }, path, target, parts, carIds);
}

/**
 * The own colours of a stock car in the MODPARTS.DAT beside the profile: what was there with `own` on top (see
 * `mergeColours`). Every colour of the car is written anew, with the tag of its record as it is now. Without such
 * a file, or with no colours at all, nothing changes.
 */
function putColours(save, path, { group, slot }, own, carIds) {
  const profile = save.profiles.find((p) => p.path === path);
  const field = group === 'extra2' ? 'modparts2' : 'modparts';
  const car = profile.cars.find((c) => c.key === `${group}:${slot}`);
  if (!profile[field] || !car || car.custom) return save;
  const handle = nameHash(handleName(group, slot));
  const all = mergeColours(customColours(profile[field].bytes, car.hash, handle), own);
  const had = Object.keys(customColours(profile[field].bytes, car.hash, handle)).length > 0;
  if (!had && !Object.keys(all).length) return save;
  const record = recordOf({ profile: profile.bytes, garage: profile.garage?.bytes, garage2: profile.garage2?.bytes }, group, slot);
  const bytes = writeOwnColours(profile[field].bytes, handle, car.hash, record, all);
  const profiles = save.profiles.map((p) => (p.path !== path ? p : describe({ ...p, [field]: { ...p[field], bytes }, [`${field}Changed`]: true }, carIds)));
  return { ...save, profiles };
}

/** Gives the car in a slot exactly the mod parts `parts`, tagged with its record as it is now (a custom car: its base car's). */
function putModParts(save, path, { group, slot }, parts, carIds) {
  const profile = profileOf(save, path);
  const field = colourFile(group);
  const car = slotAt(profile, { group, slot });
  if (!profile[field] || !car) return save;
  const handle = nameHash(handleName(group, slot));
  const record = recordOf({ profile: profile.bytes, garage: profile.garage?.bytes, garage2: profile.garage2?.bytes }, group, slot);
  const before = profile[field].bytes;
  const bytes = writeModParts(before, handle, car.hash, record, parts);
  if (!parts.length && bytes.length === before.length) return save;
  const profiles = save.profiles.map((p) => (p.path !== path ? p : describe({ ...p, [field]: { ...p[field], bytes }, [`${field}Changed`]: true }, carIds)));
  return { ...save, profiles };
}

const colourFile = (group) => (group === 'extra2' ? 'modparts2' : 'modparts');
const slotAt = (profile, { group, slot }) => profile.cars.find((c) => c.key === `${group}:${slot}`);
const profileOf = (save, path) => save.profiles.find((p) => p.path === path);

/** The own colours of the stock car in a slot, as `customColours` reads them (none for a custom car). */
function coloursIn(profile, target) {
  const car = slotAt(profile, target);
  const file = profile[colourFile(target.group)];
  return car && !car.custom && file ? customColours(file.bytes, car.hash, nameHash(handleName(target.group, target.slot))) : {};
}

/**
 * Gives the car in a slot exactly the own colours `own`, after another car with the hash `before` stood there: the
 * entries of the old car go, the new ones are written for the car now in the slot.
 */
function replaceColours(save, path, target, before, own, carIds) {
  const profile = profileOf(save, path);
  const field = colourFile(target.group);
  const car = slotAt(profile, target);
  if (!profile[field] || !car || car.custom) return save;
  const handle = nameHash(handleName(target.group, target.slot));
  const had = Object.keys(customColours(profile[field].bytes, before, handle)).length > 0;
  if (!had && !Object.keys(own).length) return save;
  const record = recordOf({ profile: profile.bytes, garage: profile.garage?.bytes, garage2: profile.garage2?.bytes }, target.group, target.slot);
  let bytes = profile[field].bytes;
  if (had && before !== car.hash) bytes = writeOwnColours(bytes, handle, before, record, {});
  bytes = writeOwnColours(bytes, handle, car.hash, record, own);
  const profiles = save.profiles.map((p) => (p.path !== path ? p : describe({ ...p, [field]: { ...p[field], bytes }, [`${field}Changed`]: true }, carIds)));
  return { ...save, profiles };
}

/** Copying, swapping and resetting work on stock cars; the custom cars of nfsu2.xyz keep their own files. */
function needStock(save, path, ...targets) {
  const profile = profileOf(save, path);
  for (const target of targets) {
    if (slotAt(profile, target)?.custom) throw new SaveError('save.customCar');
  }
}

/** The mod parts of the stock car in a slot, as `modParts` reads them. */
function partsIn(profile, target) {
  const car = slotAt(profile, target);
  const file = profile[colourFile(target.group)];
  if (!car || car.custom || !file) return [];
  const record = recordOf({ profile: profile.bytes, garage: profile.garage?.bytes, garage2: profile.garage2?.bytes }, target.group, target.slot);
  return record ? modParts(file.bytes, car.hash, nameHash(handleName(target.group, target.slot)), record) : [];
}

/** Puts a copy of the car in slot `from` into slot `to` (replacing its car): same parts, paint, tuning and own colours. */
export function copyCar(save, path, from, to, carIds) {
  needStock(save, path, from);
  const own = coloursIn(profileOf(save, path), from);
  const parts = partsIn(profileOf(save, path), from);
  let next = apply(withGarageFiles(save, path, to.group, carIds), path, (files) => copyInto(files, from, to), carIds);
  next = putModParts(next, path, to, parts, carIds);
  return replaceColours(next, path, to, 0, own, carIds);
}

/** Lets the cars of two slots change places, with their own colours. */
export function swapCars(save, path, a, b, carIds) {
  needStock(save, path, a, b);
  const profile = profileOf(save, path);
  const [ownA, ownB] = [coloursIn(profile, a), coloursIn(profile, b)];
  const [partsA, partsB] = [partsIn(profile, a), partsIn(profile, b)];
  const [hashA, hashB] = [slotAt(profile, a)?.hash, slotAt(profile, b)?.hash];
  let next = apply(save, path, (files) => swapSlots(files, a, b), carIds);
  // The entries of the car that stood in a slot before go with it (a car of another model has another hash).
  for (const [target, hash] of [[a, hashA], [b, hashB]]) {
    const field = colourFile(target.group);
    const p = profileOf(next, path);
    if (!p[field] || !hash) continue;
    const record = recordOf({ profile: p.bytes, garage: p.garage?.bytes, garage2: p.garage2?.bytes }, target.group, target.slot);
    const bytes = writeModParts(p[field].bytes, nameHash(handleName(target.group, target.slot)), hash, record, []);
    next = { ...next, profiles: next.profiles.map((q) => (q.path !== path ? q : describe({ ...q, [field]: { ...q[field], bytes }, [`${field}Changed`]: true }, carIds))) };
  }
  next = putModParts(next, path, a, partsB, carIds);
  next = putModParts(next, path, b, partsA, carIds);
  next = replaceColours(next, path, a, hashA, ownB, carIds);
  return replaceColours(next, path, b, hashB, ownA, carIds);
}

/** Back to the dealer's car: parts, paint, tuning and own colours as new, the slot stays. */
export const resetCar = (save, path, target, stock, carIds) => {
  needStock(save, path, target);
  return putStockCar(save, path, target, slotAt(profileOf(save, path), target).carId, stock, carIds);
};

export function putLook(save, path, target, keys, { unlock = false, own = null } = {}, carIds) {
  if (customStock[target.carId]) return putCustomLook(withGarageFiles(save, path, target.group, carIds), path, target, keys, carIds);
  let next = withGarageFiles(save, path, target.group, carIds);
  if (target.stock) next = putStockCar(next, path, target, target.carId, target.stock, carIds);
  const car = next.profiles.find((p) => p.path === path).cars.find((c) => c.key === `${target.group}:${target.slot}`);
  if (!car) throw new SaveError('save.noCar');
  // The record holds a part the game knows; the mod's own part goes into MODPARTS.DAT (lost without that file).
  const parts = keys.flatMap((key, slot) => (standInOf.has(key) ? [[slot, key, standInOf.get(key)]] : []));
  const recordKeys = keys.map((key) => (standInOf.has(key) ? standInOf.get(key) : key));
  next = changeCar(next, path, car, { keys: recordKeys }, carIds);
  next = putModParts(next, path, target, parts, carIds);
  next = putColours(next, path, target, own, carIds);
  return unlock && car.group !== 'myCars' ? unlockParts(next, path, [car], carIds) : next;
}

export const removeCar = (save, path, { group, slot }, carIds) => apply(save, path, (files) => dropCar(files, group, slot), carIds);

/** Marks all parts as bought for the cars in the given slots ({ group, slot }). */
export const unlockParts = (save, path, slots, carIds) =>
  apply(save, path, (files) => slots.reduce((next, { group, slot }) => unlockCar(next, group, slot), files), carIds);

const onProfile = (save, path, change, carIds) => apply(save, path, (files) => ({ ...files, profile: editProfile(files.profile, change) }), carIds);

/** Shows the earned shops on the map; `career` is data/career.json. */
export const revealShops = (save, path, career, carIds) => onProfile(save, path, (bytes) => showShops(bytes, career), carIds);

/** Moves the story to a stage (see `setStage` of career.js). */
export const changeStage = (save, path, career, stage, carIds) => onProfile(save, path, (bytes) => setStage(bytes, career, stage), carIds);

/** Wins or reopens the races of a stage, some races or the photo goals (see `setRaces`). */
export const changeRaces = (save, path, career, which, won, carIds) => onProfile(save, path, (bytes) => setRaces(bytes, career, which, won), carIds);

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

const folderOf = (path) => path.slice(0, path.lastIndexOf('/') + 1);

/** The names a profile of nfsu2.xyz may have: the same short names the game takes. */
export const validProfileName = (name) => /^[A-Za-z0-9_-]([A-Za-z0-9 _-]{0,5}[A-Za-z0-9_-])?$/.test(name);

/** Removes a profile with everything in its folder from a backup; one profile always stays. */
export function deleteProfile(save, path) {
  if (save.type !== 'zip') throw new SaveError('save.notBackup');
  if (save.profiles.length < 2) throw new SaveError('save.lastProfile');
  const folder = folderOf(path);
  return { ...save, entries: save.entries.filter((e) => !e.name.startsWith(folder)), profiles: save.profiles.filter((p) => p.path !== path) };
}

/** Adds a second copy of a profile under a new name, with its GARAGE.DAT, MODPARTS.DAT and the other files of its folder. */
export function duplicateProfile(save, path, name, carIds) {
  if (save.type !== 'zip') throw new SaveError('save.notBackup');
  if (!validProfileName(name)) throw new SaveError('save.badName');
  const from = profileOf(save, path);
  const folder = folderOf(path);
  const parent = folderOf(folder.slice(0, -1));
  const target = `${parent}${name}/`;
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  if (save.profiles.some((p) => same(p.name, name)) || save.entries.some((e) => same(e.name.slice(0, target.length), target))) throw new SaveError('save.nameTaken');
  const moved = (file) => file && { ...file, path: `${target}${file.path.slice(folder.length)}` };
  const bytes = renameProfile(from.bytes, name);
  const content = new Map([[path, bytes]]);
  for (const field of ['garage', 'garage2', 'modparts', 'modparts2']) if (from[field]) content.set(from[field].path, from[field].bytes);
  const copies = save.entries.filter((e) => e.name.startsWith(folder)).map((e) => {
    const to = e.name === path ? `${target}${name}` : `${target}${e.name.slice(folder.length)}`;
    return content.has(e.name) ? newEntry(to, content.get(e.name), e.time) : { ...e, name: to, nameBytes: new TextEncoder().encode(to) };
  });
  const copy = describe({
    path: `${target}${name}`, bytes, garage: moved(from.garage), garage2: moved(from.garage2), modparts: moved(from.modparts), modparts2: moved(from.modparts2), web: save.web,
  }, carIds);
  return { ...save, entries: [...save.entries, ...copies], profiles: [...save.profiles, copy] };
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
