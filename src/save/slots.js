// Putting cars into the garage and taking them out. Works on { profile, garage } bytes and answers
// the changed bytes plus what the files beside the profile have to be told.
import { SaveError } from './errors.js';
import { driveFirstCar, garageRecord, GROUPS, readGarageSlot, readSlot, redirectCar, slotRecord, stockHandle, stockRating, writeGarageSlot, writeSlot } from './profile.js';
import { emptyRecord, nameHash, newRecord, ownAllParts } from './records.js';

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
