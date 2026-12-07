// What nfsu2.xyz (the game in the browser) keeps beside a profile:
// GARAGE.DAT   career slots 6-10. Bound to the profile by a fingerprint of the profile's cars:
//              if the cars change and the fingerprint does not, the browser game ignores the file.
// MODPARTS.DAT parts and looks of mods, per car slot; its head carries the same fingerprint.
// Layout as in the browser game's runtime/garage.c and modpacks.c, checked against a real backup.
import { CARS_SIZE, DATA } from './profile.js';

const MODPARTS = { magic: 0x504d324e, head: 0x4448504d, headKind: 3, start: 16, size: 32 };
const GARAGE_AT = { fingerprint: 8, drive: 16, quickRace: 20, standIn: 24, records: 32 };

const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** FNV-1a 64 over the cars of a profile, as eight bytes. */
export function fingerprint(profile) {
  let hash = 0xcbf29ce484222325n;
  for (let i = DATA; i < DATA + CARS_SIZE; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(profile[i])) * 0x100000001b3n);
  const out = new Uint8Array(8);
  view(out).setBigUint64(0, hash, true);
  return out;
}

/** Whether the browser game would load this GARAGE.DAT together with this profile. */
export function isLinked(garage, profile) {
  return fingerprint(profile).every((v, i) => garage[GARAGE_AT.fingerprint + i] === v);
}

/**
 * A copy of GARAGE.DAT bound to `profile`. `gone` is the handle of a car that no longer exists and
 * `instead` the car taking its place wherever the header remembers it.
 */
export function linkGarage(garage, profile, gone = 0, instead = 0) {
  const out = garage.slice();
  const v = view(out);
  out.set(fingerprint(profile), GARAGE_AT.fingerprint);
  if (gone) {
    for (const at of [GARAGE_AT.drive, GARAGE_AT.quickRace]) if (v.getUint32(at, true) === gone) v.setUint32(at, 0, true);
    if (v.getUint32(GARAGE_AT.standIn, true) === gone) v.setUint32(GARAGE_AT.standIn, instead, true);
  }
  return out;
}

export function isModParts(bytes) {
  if (bytes.length < MODPARTS.start) return false;
  const v = view(bytes);
  return v.getUint32(0, true) === MODPARTS.magic && v.getUint32(4, true) === 1 && bytes.length === MODPARTS.start + v.getUint32(8, true) * MODPARTS.size;
}

/** A copy of MODPARTS.DAT bound to `profile`, without the entries of the cars in `gone` (handles). */
export function linkModParts(modparts, profile, gone = []) {
  const v = view(modparts);
  const entries = [];
  for (let at = MODPARTS.start; at < modparts.length; at += MODPARTS.size) {
    const head = v.getUint32(at + 28, true) === MODPARTS.headKind && v.getUint32(at, true) === MODPARTS.head;
    if (!head && gone.includes(v.getUint32(at, true))) continue;
    const entry = modparts.slice(at, at + MODPARTS.size);
    if (head) entry.set(fingerprint(profile), 12);
    entries.push(entry);
  }
  const out = new Uint8Array(MODPARTS.start + entries.length * MODPARTS.size);
  out.set(modparts.subarray(0, MODPARTS.start));
  view(out).setUint32(8, entries.length, true);
  entries.forEach((entry, i) => out.set(entry, MODPARTS.start + i * MODPARTS.size));
  return out;
}

/** Whether a backup ZIP comes from nfsu2.xyz: it carries the browser game's own files beside the profile. */
export const isWebBackup = (names) => names.some((n) => ['settings.ini', 'registry.txt', 'autosave-profiles.txt'].includes(n) || /(^|\/)(GARAGE|MODPARTS)\.DAT$/.test(n));

/**
 * The own colours of a car: { [part slot]: { [colour key]: { colour: [r, g, b], shimmer: [r, g, b] | null, flag } } }.
 * MODPARTS.DAT keeps each as one or two entries of kind 11 (car handle and hash, 8 bytes of data, colour key,
 * the car's tag, kind). The data of the first is: part slot, flag (the finish: 0 gloss, 1 metal, 2 custom paint),
 * r, g, b, 0, hue in degrees (two bytes). The second is the shimmer colour: slot, 1, r, g, b, 1, 0, 0.
 * The slot is that of the colour in the car record (0x3f body paint, 0x49 rim paint, ...). The key is the stock
 * colour the own one replaces. The tag is that of the car's record (`identityTag`), so the colours belong to
 * exactly that state of the car.
 */
export function customColours(modparts, carHash, carHandle = 0) {
  const out = {};
  if (!modparts || !isModParts(modparts)) return out;
  const v = view(modparts);
  for (let at = MODPARTS.start; at < modparts.length; at += MODPARTS.size) {
    // The entry names its car by handle (the slot) and hash; with a handle only that slot's colours count.
    if (v.getUint32(at + 28, true) !== 11 || v.getUint32(at + 4, true) !== carHash || (carHandle && v.getUint32(at, true) !== carHandle)) continue;
    const slot = modparts[at + 8];
    const key = v.getUint32(at + 16, true);
    const rgb = [modparts[at + 10], modparts[at + 11], modparts[at + 12]];
    const colours = (out[slot] ??= {});
    if (!colours[key]) colours[key] = { colour: rgb, shimmer: null, flag: modparts[at + 9] };
    else if (!colours[key].shimmer) colours[key].shimmer = rgb;
  }
  return out;
}

const KIND_COLOUR = 11;

/** The hue of a colour in whole degrees, the way the entries keep it. */
export function hueOf([r, g, b]) {
  const max = Math.max(r, g, b);
  const span = max - Math.min(r, g, b);
  if (!span) return 0;
  const sector = max === r ? ((g - b) / span) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return Math.round((sector * 60 + 360) % 360);
}

/** The own colours `base` has with those of `change` on top; a colour of `change` that is null takes the one of `base` away. */
export function mergeColours(base, change) {
  const out = {};
  for (const source of [base, change]) {
    for (const [slot, keys] of Object.entries(source ?? {})) {
      for (const [key, own] of Object.entries(keys)) {
        if (own) (out[slot] ??= {})[key] = own;
        else if (out[slot]) delete out[slot][key];
      }
    }
  }
  for (const slot of Object.keys(out)) if (!Object.keys(out[slot]).length) delete out[slot];
  return out;
}

/**
 * A copy of MODPARTS.DAT in which the car of one slot has exactly the own colours in `own` (as `customColours` has
 * them; take `mergeColours` to keep what is there). `record` is the car's record as it is to be saved: every entry
 * carries its tag.
 */
export function writeOwnColours(modparts, handle, car, record, own) {
  const v = view(modparts);
  const kept = [];
  for (let at = MODPARTS.start; at < modparts.length; at += MODPARTS.size) {
    const entry = modparts.slice(at, at + MODPARTS.size);
    const mine = v.getUint32(at + 28, true) === KIND_COLOUR && v.getUint32(at, true) === handle && v.getUint32(at + 4, true) === car;
    if (!mine) kept.push(entry);
  }
  const tag = identityTag(record);
  const entry = (slot, key, rgb, shimmer, flag) => {
    const e = new Uint8Array(MODPARTS.size);
    const w = view(e);
    w.setUint32(0, handle, true);
    w.setUint32(4, car, true);
    e[8] = slot;
    e[9] = shimmer ? 1 : flag;
    e.set(rgb, 10);
    e[13] = shimmer ? 1 : 0;
    if (!shimmer) w.setUint16(14, hueOf(rgb), true);
    w.setUint32(16, key, true);
    e.set(tag, 20);
    w.setUint32(28, KIND_COLOUR, true);
    return e;
  };
  const added = [];
  for (const [slot, keys] of Object.entries(own)) {
    for (const [key, { colour, shimmer, flag = 0 }] of Object.entries(keys)) {
      added.push(entry(Number(slot), Number(key), colour, false, flag));
      if (shimmer) added.push(entry(Number(slot), Number(key), shimmer, true, flag));
    }
  }
  const all = [...kept, ...added];
  const out = new Uint8Array(MODPARTS.start + all.length * MODPARTS.size);
  out.set(modparts.subarray(0, MODPARTS.start));
  view(out).setUint32(8, all.length, true);
  all.forEach((e, i) => out.set(e, MODPARTS.start + i * MODPARTS.size));
  return out;
}

const KIND_CUSTOM_CAR = 12;
const KIND_CUSTOM_PARTS = 15;

/**
 * The custom cars of nfsu2.xyz. The profile holds such a car as the stock car it is built on; MODPARTS.DAT
 * names it per slot (kind 12: slot handle, the custom car's hash, the base car's hash, ..., an id) and keeps
 * its changed parts (kind 15: the slot handle, four part slot numbers packed in one word, four part keys, the id).
 * Returns Map(handle -> { car, base, overrides: [[slot, key], ...] }).
 */
export function customCars(modparts) {
  const out = new Map();
  if (!modparts || !isModParts(modparts)) return out;
  const v = view(modparts);
  for (let at = MODPARTS.start; at < modparts.length; at += MODPARTS.size) {
    const kind = v.getUint32(at + 28, true);
    const handle = v.getUint32(at, true);
    if (kind === KIND_CUSTOM_CAR && v.getUint32(at + 12, true) === 0) out.set(handle, { car: v.getUint32(at + 4, true), base: v.getUint32(at + 8, true), id: v.getUint32(at + 16, true), overrides: [] });
  }
  for (let at = MODPARTS.start; at < modparts.length; at += MODPARTS.size) {
    if (v.getUint32(at + 28, true) !== KIND_CUSTOM_PARTS) continue;
    const found = out.get(v.getUint32(at, true));
    if (!found || found.id !== v.getUint32(at + 24, true)) continue;
    for (let i = 0; i < 4; i++) found.overrides.push([modparts[at + 4 + i], v.getUint32(at + 8 + i * 4, true)]);
  }
  return out;
}

const KEY_COUNT = 170;
const TAG = { from: 28, to: 712 };

/** The tag of a custom car's identity: FNV-1a 64 over the part section of the base car's record, as eight bytes. */
export function identityTag(record) {
  let hash = 0xcbf29ce484222325n;
  for (let i = TAG.from; i < TAG.to; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(record[i])) * 0x100000001b3n);
  const out = new Uint8Array(8);
  view(out).setBigUint64(0, hash, true);
  return out;
}

/**
 * A copy of MODPARTS.DAT in which the custom car of one slot has `keys` for its look. The profile keeps holding the
 * base car; only the keys that differ from the car's stock keys are written, four to an entry. `record` is the base
 * car's record in that slot: the identity carries its tag.
 */
export function writeCustomCar(modparts, handle, { car, base, keys, stock, record }) {
  const v = view(modparts);
  const entries = [];
  for (let at = MODPARTS.start; at < modparts.length; at += MODPARTS.size) entries.push(modparts.slice(at, at + MODPARTS.size));
  const word = (e, i) => view(e).getUint32(i * 4, true);
  const identity = (e) => word(e, 7) === KIND_CUSTOM_CAR && word(e, 3) === 0;
  const old = entries.find((e) => identity(e) && word(e, 0) === handle);
  let id = old && word(old, 1) === car && word(old, 2) === base ? word(old, 4) : 0;
  id ||= (Math.random() * 0x100000000) >>> 0 || 1;
  const me = new Uint8Array(MODPARTS.size);
  const m = view(me);
  [handle, car, base, 0, id].forEach((w, i) => m.setUint32(i * 4, w, true));
  me.set(identityTag(record), 20);
  m.setUint32(28, KIND_CUSTOM_CAR, true);
  const kept = entries.filter((e) => !(word(e, 0) === handle && (word(e, 7) === KIND_CUSTOM_PARTS || identity(e))));
  const changed = [];
  for (let slot = 0; slot < KEY_COUNT; slot++) if (keys[slot] !== stock[slot] && keys[slot]) changed.push([slot, keys[slot]]);
  const parts = [];
  for (let i = 0; i < changed.length; i += 4) {
    const group = Array.from({ length: 4 }, (_, k) => changed[Math.min(i + k, changed.length - 1)]);
    const e = new Uint8Array(MODPARTS.size);
    const w = view(e);
    w.setUint32(0, handle, true);
    group.forEach(([slot, key], k) => {
      e[4 + k] = slot;
      w.setUint32(8 + k * 4, key, true);
    });
    w.setUint32(24, id, true);
    w.setUint32(28, KIND_CUSTOM_PARTS, true);
    parts.push(e);
  }
  const all = [...kept, me, ...parts];
  const out = new Uint8Array(MODPARTS.start + all.length * MODPARTS.size);
  out.set(modparts.subarray(0, MODPARTS.start));
  view(out).setUint32(8, all.length, true);
  all.forEach((e, i) => out.set(e, MODPARTS.start + i * MODPARTS.size));
  return out;
}
