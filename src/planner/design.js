// A look as a small JSON text, to pass on. It holds the car and the part keys that differ from the
// dealer's car, nothing else of a savegame.
import { LOOK_SLOTS, openPlanner } from './model.js';

const MAX_LENGTH = 65536;
const isKey = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

const short = (value) => String(value ?? '').trim().slice(0, 40);

/** The look of `keys` on the planner's car as text, under a name and, if given, an author. */
export function writeDesign(planner, keys, name, author = '') {
  const parts = Object.fromEntries(LOOK_SLOTS.filter((slot) => keys[slot] !== planner.stock[slot]).map((slot) => [slot, keys[slot]]));
  return JSON.stringify({ app: 'dyno-garage', kind: 'design', version: 1, car: planner.carId, name: short(name), ...(short(author) && { author: short(author) }), parts }, null, 1);
}

/**
 * Reads such a text: { carId, name, author, keys, missing }, with `keys` built on the dealer's car. Only parts
 * the planner offers for that car get through, so a stranger's file cannot put anything else into a
 * savegame; `missing` counts the rest. Null if the text is no design.
 */
export function readDesign(text, data, stock) {
  if (typeof text !== 'string' || text.length > MAX_LENGTH) return null;
  let found;
  try {
    found = JSON.parse(text);
  } catch {
    return null;
  }
  if (found?.app !== 'dyno-garage' || found.kind !== 'design' || found.version !== 1) return null;
  if (typeof found.car !== 'string' || !Object.hasOwn(data.cars, found.car)) return null;
  if (typeof found.parts !== 'object' || found.parts === null || Array.isArray(found.parts)) return null;
  const planner = openPlanner(data, stock, found.car);
  const keys = [...planner.stock];
  let missing = 0;
  for (const [slot, key] of Object.entries(found.parts)) {
    if (!LOOK_SLOTS.includes(Number(slot)) || !isKey(key)) return null;
    if (planner.allows(Number(slot), key)) keys[Number(slot)] = key;
    else missing++;
  }
  return { carId: found.car, name: short(found.name), author: short(found.author), keys, missing };
}

/** Puts a look on a car: its look slots are taken over, everything else of the car stays. */
export function applyDesign(car, look) {
  const next = [...car];
  for (const slot of LOOK_SLOTS) next[slot] = look[slot];
  return next;
}

/**
 * What a look puts into a garage slot ({ group, slot, car }): a car of the same model gets the look and
 * keeps everything else; an empty slot or another model gets a new car, built on the dealer's keys.
 */
export function intoSlot(slot, carId, stockKeys, look) {
  if (slot.car?.carId === carId) return { target: slot.car, keys: applyDesign(slot.car.keys, look) };
  return { target: { group: slot.group, slot: slot.slot, carId }, keys: applyDesign(stockKeys, look) };
}
