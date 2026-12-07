// Car records inside a profile and inside nfsu2.xyz's GARAGE.DAT: both use the same layout.
import { SaveError } from './errors.js';

const HEAD = 20; // 5 words before the car body: ?, car id, rating, used, kind
const BODY = { name: 0x08, base: 0x0c, levels: 0x2b4, uniques: 0x2dc, parts: 0x304, tunes: 0x348, size: 0x418 };
export const PART_COUNT = 68;
export const TUNE_SIZE = 41; // 23 sliders, 9 ECU bars, 9 turbo bars; 100 = middle
/** Race type of each of the five tuning sets (switch at 0x5269df). */
export const TUNE_MODES = ['circuit', 'drag', 'drift', 'streetx', 'url'];

const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The string hash the game uses for names. */
export function nameHash(text) {
  let hash = 0xffffffff;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 33) + text.charCodeAt(i)) >>> 0;
  return hash;
}

/** Visual part keys of a car (body kit, paint, vinyls, ...). */
export const KEY_COUNT = 170;
/** A career record holds the car, lock and bought flags and what was bought for it. */
export const CAREER_RECORD = 0x7f2;
/** A "My Cars" record holds the car only. */
export const MY_RECORD = 0x430;
const AT = { handle: 4, rating: 8, used: 12, kind: 16, locked: 0x430, bought: 0x431 };
const KEYS = 0x0c;
const KIND = { career: 4, mine: 2 };

/**
 * Where a career record notes which parts were bought for its car: one bit per part (FUN_00503b10
 * and FUN_005155a0). The shop offers a bought part regardless of the career's progress. The money
 * spent and the prices that follow are left alone.
 */
const OWNED = [[0x436, 0x6c6], [0x6ca, 0x6d2], [0x7e2, CAREER_RECORD]];

export const allOwned = (record) => OWNED.every(([from, to]) => record.subarray(from, to).every((v) => v === 0xff));

/** Marks every part as bought for the car of a career record. */
export function ownAllParts(record) {
  const out = record.slice();
  for (const [from, to] of OWNED) out.fill(0xff, from, to);
  return out;
}

/** A free slot, as the game prepares one: only the tuning positions stand on default. */
export function emptyRecord({ handle = 0, career, locked = false }) {
  const out = new Uint8Array(career ? CAREER_RECORD : MY_RECORD);
  const v = view(out);
  v.setUint32(AT.handle, career ? handle : 0, true);
  v.setUint32(AT.used, career ? 1 : 0, true);
  v.setUint32(AT.kind, career ? KIND.career : KIND.mine, true);
  out.fill(100, HEAD + BODY.tunes, HEAD + BODY.tunes + TUNE_MODES.length * TUNE_SIZE);
  if (career && locked) out[AT.locked] = 1;
  return out;
}

/** A stock car, byte for byte as the game's dealer creates it (checked by `npm run game:verify`). */
export function newRecord(carId, stock, { handle, career }) {
  const out = emptyRecord({ handle, career });
  const v = view(out);
  v.setUint32(AT.handle, handle, true);
  v.setFloat32(AT.rating, stock.rating, true);
  v.setUint32(AT.used, 1, true);
  v.setUint32(HEAD, 1, true);
  v.setUint32(HEAD + BODY.name, nameHash(carId), true);
  stock.keys.forEach((key, i) => v.setUint32(HEAD + KEYS + i * 4, key, true));
  if (career) out[AT.bought] = 1;
  return out;
}

/**
 * The car of `source` (a record of a career slot or of My Cars) in a new record for another slot: what makes the car
 * (rating, parts, paint, tuning) comes along, handle and lock are the new slot's. A career record also carries what
 * was bought for it; a car coming from My Cars has nothing bought.
 */
export function carRecord(source, fromCareer, { handle, career, locked = false }) {
  const out = emptyRecord({ handle, career, locked });
  out.set(source.subarray(AT.rating, AT.used), AT.rating);
  out.set(source.subarray(HEAD, HEAD + BODY.size), HEAD);
  view(out).setUint32(AT.handle, handle, true);
  view(out).setUint32(AT.used, 1, true);
  if (career && fromCareer) out.set(source.subarray(AT.bought, CAREER_RECORD), AT.bought);
  else if (career) out[AT.bought] = 1;
  return out;
}

/** The parts of a record that differ from car to car. */
export function stockData(record) {
  const v = view(record);
  return {
    hash: v.getUint32(HEAD + BODY.name, true),
    rating: v.getFloat32(AT.rating, true),
    keys: Array.from({ length: KEY_COUNT }, (_, i) => v.getUint32(HEAD + KEYS + i * 4, true)),
  };
}

/** Handle, lock and "a car is in it" of a slot, filled or not. */
export function slotState(bytes, offset, career) {
  const v = view(bytes);
  return {
    handle: v.getUint32(offset + AT.handle, true),
    filled: v.getUint32(offset + HEAD + BODY.name, true) !== 0 && v.getUint32(offset + AT.used, true) === 1,
    locked: career && bytes[offset + AT.locked] !== 0,
  };
}

/** The car at `offset`, or null if the slot is empty. Cars unknown to the game data get carId null. */
export function readRecord(bytes, offset, byHash) {
  const v = view(bytes);
  const body = offset + HEAD;
  if (body + BODY.size > bytes.length) return null;
  const hash = v.getUint32(body + BODY.name, true);
  if (!hash || v.getUint32(offset + 12, true) !== 1) return null;
  const parts = [];
  for (let i = 0; i < PART_COUNT; i++) if (bytes[body + BODY.parts + i]) parts.push(i);
  return {
    carId: byHash.get(hash) ?? null,
    hash,
    rating: v.getFloat32(offset + 8, true),
    levels: Array.from({ length: 10 }, (_, i) => v.getFloat32(body + BODY.levels + i * 4, true)),
    uniques: Array.from({ length: 10 }, (_, i) => v.getUint32(body + BODY.uniques + i * 4, true)),
    parts,
    tunes: TUNE_MODES.map((_, i) => Array.from(bytes.subarray(body + BODY.tunes + i * TUNE_SIZE, body + BODY.tunes + (i + 1) * TUNE_SIZE))),
    keys: Array.from({ length: KEY_COUNT }, (_, i) => v.getUint32(offset + HEAD + KEYS + i * 4, true)),
  };
}

/** Writes the given fields of one car into `out`; everything else stays byte for byte. */
export function patchRecord(out, offset, car, changes) {
  const v = view(out);
  const body = offset + HEAD;
  if (body + BODY.size > out.length || v.getUint32(body + BODY.name, true) !== car.hash) throw new SaveError('save.noCar');
  if (changes.parts) {
    out.fill(0, body + BODY.parts, body + BODY.parts + PART_COUNT);
    for (const id of changes.parts) {
      if (!Number.isInteger(id) || id < 0 || id >= PART_COUNT) throw new SaveError('save.badValue');
      out[body + BODY.parts + id] = 1;
    }
  }
  changes.levels?.forEach((level, i) => v.setFloat32(body + BODY.levels + i * 4, level, true));
  changes.uniques?.forEach((flag, i) => v.setUint32(body + BODY.uniques + i * 4, flag ? 1 : 0, true));
  changes.tunes?.forEach((tune, i) => {
    if (!tune) return;
    if (tune.length !== TUNE_SIZE || tune.some((b) => !Number.isInteger(b) || b < 0 || b > 200)) throw new SaveError('save.badValue');
    out.set(tune, body + BODY.tunes + i * TUNE_SIZE);
  });
  if (changes.keys) {
    if (changes.keys.length !== KEY_COUNT || changes.keys.some((k) => !Number.isInteger(k) || k < 0 || k > 0xffffffff)) throw new SaveError('save.badValue');
    changes.keys.forEach((key, i) => v.setUint32(body + KEYS + i * 4, key, true));
  }
  if (Number.isFinite(changes.rating)) v.setFloat32(offset + 8, changes.rating, true);
}
