// Putting cars into the garage and taking them out. Works on { profile, garage } bytes and answers
// the changed bytes plus what the files beside the profile have to be told.
import { SaveError } from './errors.js';
import { driveFirstCar, garageRecord, GROUPS, readGarageSlot, readSlot, redirectCar, slotRecord, stockHandle, stockRating, writeGarageSlot, writeSlot } from './profile.js';
import { carRecord, emptyRecord, nameHash, newRecord, ownAllParts } from './records.js';

/** Career slots 1-5 are in the profile, 6-10 in GARAGE.DAT and 11-20 in GARAGE2.DAT: their handles count on. */
const FIRST = { career: 0, extra: GROUPS.career.count, extra2: GROUPS.career.count + 5 };
export const handleName = (group, slot) => (group === 'myCars' ? `TUNED_CAR_${slot}` : `CAREER_SLOT_${FIRST[group] + slot}`);
const FILE = { extra: 'garage', extra2: 'garage2' };

const stateOf = (files, group, slot) => {
  if (!FILE[group]) return readSlot(files.profile, group, slot);
  if (!files[FILE[group]]) throw new SaveError('save.noCar');
  return readGarageSlot(files[FILE[group]], slot);
};

const store = (files, group, slot, record) => (FILE[group]
  ? { ...files, [FILE[group]]: writeGarageSlot(files[FILE[group]], slot, record) }
  : { ...files, profile: writeSlot(files.profile, group, slot, record) });

/** The handle of the first filled slot among the five career slots, except `slot`. */
function otherCareerCar(profile, slot = -1) {
  for (let i = 0; i < GROUPS.career.count; i++) {
    const state = readSlot(profile, 'career', i);
    if (i !== slot && state.filled) return state.handle;
  }
  return 0;
}

/**
 * Puts a new stock car into a slot, replacing whatever was in it. A locked slot is opened.
 * `stock` is the car's entry of data/stockcars.json.
 */
export function putCar(files, group, slot, carId, stock) {
  const before = stateOf(files, group, slot);
  if (FILE[group] && !otherCareerCar(files.profile)) throw new SaveError('save.firstFive');
  const handle = before.handle || nameHash(handleName(group, slot));
  // As the dealer would, with the rating the profile's own game data gives this car.
  const rating = stockRating(files.profile, stock.index) ?? stock.rating;
  let next = store(files, group, slot, newRecord(carId, { ...stock, rating }, { handle, career: group !== 'myCars' }));
  if (group === 'career') next = { ...next, profile: driveFirstCar(next.profile, handle) };
  return { ...next, gone: before.filled ? handle : 0, instead: handle };
}

export const recordOf = (files, group, slot) => (FILE[group] ? garageRecord(files[FILE[group]], slot) : slotRecord(files.profile, group, slot));

const sameSlot = (a, b) => a.group === b.group && a.slot === b.slot;

/** The record for the car of `from` in the slot `to`, which keeps its own handle; `state` is what `to` was. */
function carFor(files, from, to, state) {
  const handle = state.handle || nameHash(handleName(to.group, to.slot));
  return carRecord(recordOf(files, from.group, from.slot), from.group !== 'myCars', { handle, career: to.group !== 'myCars' });
}

/** Puts a second copy of the car of slot `from` into slot `to`, replacing what was there. The first stays. */
export function copyCar(files, from, to) {
  if (sameSlot(from, to) || !stateOf(files, from.group, from.slot).filled) throw new SaveError('save.noCar');
  const before = stateOf(files, to.group, to.slot);
  if (FILE[to.group] && !otherCareerCar(files.profile)) throw new SaveError('save.firstFive');
  const handle = before.handle || nameHash(handleName(to.group, to.slot));
  let next = store(files, to.group, to.slot, carFor(files, from, to, before));
  if (to.group === 'career') next = { ...next, profile: driveFirstCar(next.profile, handle) };
  return { ...next, gone: before.filled ? handle : 0, instead: handle };
}

/** Lets two filled slots exchange their cars. Every slot keeps its handle, so the career keeps pointing at the slot. */
export function swapCars(files, a, b) {
  if (sameSlot(a, b)) throw new SaveError('save.noCar');
  const [stateA, stateB] = [a, b].map((s) => stateOf(files, s.group, s.slot));
  if (!stateA.filled || !stateB.filled) throw new SaveError('save.noCar');
  const toA = carFor(files, b, a, stateA);
  const toB = carFor(files, a, b, stateB);
  return store(store(files, a.group, a.slot, toA), b.group, b.slot, toB);
}

/** Marks every part as bought for one career car, so its shop offers all of them. */
export function unlockCar(files, group, slot) {
  if (group === 'myCars' || !stateOf(files, group, slot).filled) throw new SaveError('save.noCar');
  return store(files, group, slot, ownAllParts(recordOf(files, group, slot)));
}

/** Empties a slot. One of the five career slots of the profile always keeps a car. */
export function dropCar(files, group, slot) {
  const before = stateOf(files, group, slot);
  if (!before.filled) throw new SaveError('save.noCar');
  const instead = group === 'myCars' ? stockHandle(files.profile) : otherCareerCar(files.profile, group === 'career' ? slot : -1);
  if (!instead) throw new SaveError('save.lastCar');
  const next = store(files, group, slot, emptyRecord({ handle: before.handle, career: group !== 'myCars' }));
  return { ...next, profile: redirectCar(next.profile, before.handle, instead), gone: before.handle, instead };
}
