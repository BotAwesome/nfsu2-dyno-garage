// NFSU2 PC profile ("MC02", 54 966 bytes). Layout taken from the serializer in speed2.exe
// (FUN_0052a280, FUN_005166b0 and FUN_00529230) and checked against real saves. Only the fields
// being edited are written, everything else stays byte for byte, and the checksums are renewed.
import { SaveError } from './errors.js';
import { emptyRecord, nameHash, patchRecord, readRecord, slotState } from './records.js';

export { SaveError } from './errors.js';
export { nameHash, PART_COUNT, TUNE_MODES, TUNE_SIZE } from './records.js';

export const PROFILE_SIZE = 54966;
const MAGIC = 0x4d433032;
const VERSION = 0x10d;
/** Start of the data part; all positions below count from here. */
export const DATA = 0x24;
const NAME_AT = 0xd201;
/** Length of the cars at the start of the data. */
export const CARS_SIZE = 39230;
const STOCK_HANDLE = 4; // handle of the first car of the stock list
const STOCK_ENTRY = 24; // one car of that list: ?, handle, rating, ?, ?, car type
const STOCK_COUNT = 0x480;
const MONEY_AT = 0xa146;
const HAS_CAR_AT = 0xad5a; // the career drives a car ...
const CAR_AT = 0xad5b; // ... this one (its slot handle)
export const MAX_MONEY = 999_999_999;

/** Car blocks inside the data part: offset of the first record, record stride, count. */
export const GROUPS = {
  career: { start: 0x5844, stride: 0x7f2, count: 5 },
  myCars: { start: 0x484, stride: 0x430, count: 20 },
};
/**
 * nfsu2.xyz keeps career cars beyond the five original slots in two files with the same records:
 * GARAGE.DAT (slots 6-10, magic N2GA) and, after Caleb, GARAGE2.DAT (slots 11-20, magic N2G2).
 */
const GARAGE = { start: 0x20, stride: 0x7f2, magics: { extra: 0x4147324e, extra2: 0x3247324e } };

const CRC_TABLE = Array.from({ length: 256 }, (_, i) => {
  let c = (i << 24) >>> 0;
  for (let k = 0; k < 8; k++) c = (c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1) >>> 0;
  return c;
});

/** EA's CRC32 variant: the first four bytes seed the register. */
export function eaCrc(bytes) {
  let c = ~(((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0) >>> 0;
  for (let i = 4; i < bytes.length; i++) c = (((c << 8) | bytes[i]) ^ CRC_TABLE[c >>> 24]) >>> 0;
  return ~c >>> 0;
}

const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const hashes = (carIds) => new Map(carIds.map((id) => [nameHash(id), id]));

export function isProfile(bytes) {
  return bytes.length === PROFILE_SIZE && view(bytes).getUint32(0, true) === MAGIC;
}

/** Throws a SaveError if the file is not an intact profile. */
export function checkProfile(bytes) {
  if (!isProfile(bytes)) throw new SaveError('save.notProfile');
  const v = view(bytes);
  const [total, extraSize, dataSize, extraCrc, dataCrc, headCrc] = [4, 8, 12, 16, 20, 24].map((o) => v.getUint32(o, true));
  if (total !== bytes.length || 0x1c + extraSize + dataSize !== total) throw new SaveError('save.damaged');
  if (eaCrc(bytes.subarray(0, 0x18)) !== headCrc || eaCrc(bytes.subarray(0x1c, 0x1c + extraSize)) !== extraCrc || eaCrc(bytes.subarray(0x1c + extraSize)) !== dataCrc) {
    throw new SaveError('save.damaged');
  }
  if (v.getUint32(0x1c, true) !== VERSION) throw new SaveError('save.version');
}

/** A copy of the profile under another name (the 16 bytes of the name), with new checksums. */
export function renameProfile(bytes, name) {
  return editProfile(bytes, (out) => {
    out.fill(0, DATA + NAME_AT, DATA + NAME_AT + 16);
    out.set([...name].map((c) => c.charCodeAt(0)), DATA + NAME_AT);
  });
}

export function profileName(bytes) {
  let name = '';
  for (let i = DATA + NAME_AT; i < DATA + NAME_AT + 16 && bytes[i]; i++) name += String.fromCharCode(bytes[i]);
  return name;
}

function readBlock(bytes, byHash, group, start, stride, count) {
  const cars = [];
  for (let slot = 0; slot < count; slot++) {
    const offset = start + slot * stride;
    const car = readRecord(bytes, offset, byHash);
    if (car) cars.push({ key: `${group}:${slot}`, group, slot, offset, ...car });
  }
  return cars;
}

/** All cars of a profile that belong to the player. `carIds` are the names known from the game data. */
export function readCars(bytes, carIds) {
  const byHash = hashes(carIds);
  return Object.entries(GROUPS).flatMap(([group, g]) => readBlock(bytes, byHash, group, DATA + g.start, g.stride, g.count));
}

/** How many slots a new GARAGE.DAT ('extra', slots 6-10) and GARAGE2.DAT ('extra2', slots 11-20) hold. */
export const GARAGE_SLOTS = { extra: 5, extra2: 10 };

/** A garage file of free, open slots; `handles` are the handles of its slots. Not bound to a profile yet. */
export function newGarageFile(kind, handles) {
  const out = new Uint8Array(GARAGE.start + GARAGE_SLOTS[kind] * GARAGE.stride);
  const v = view(out);
  v.setUint32(0, GARAGE.magics[kind], true);
  v.setUint32(4, 1, true);
  handles.forEach((handle, i) => out.set(emptyRecord({ handle, career: true }), GARAGE.start + i * GARAGE.stride));
  return out;
}

/** Which garage file this is, 'extra' (GARAGE.DAT) or 'extra2' (GARAGE2.DAT), or null. */
export function garageKind(bytes) {
  if (bytes.length <= GARAGE.start || (bytes.length - GARAGE.start) % GARAGE.stride !== 0) return null;
  const magic = view(bytes).getUint32(0, true);
  return Object.entries(GARAGE.magics).find(([, m]) => m === magic)?.[0] ?? null;
}

export const isGarageFile = (bytes) => garageKind(bytes) !== null;
export const isGarageFile1 = (bytes) => garageKind(bytes) === 'extra';
export const isGarageFile2 = (bytes) => garageKind(bytes) === 'extra2';

export const garageSlots = (bytes) => (isGarageFile(bytes) ? (bytes.length - GARAGE.start) / GARAGE.stride : 0);

export function readGarageCars(bytes, carIds) {
  if (!isGarageFile(bytes)) return [];
  return readBlock(bytes, hashes(carIds), garageKind(bytes), GARAGE.start, GARAGE.stride, garageSlots(bytes));
}

function garageAt(bytes, slot) {
  if (!(slot >= 0 && slot < garageSlots(bytes))) throw new SaveError('save.noCar');
  return GARAGE.start + slot * GARAGE.stride;
}

export const readGarageSlot = (bytes, slot) => slotState(bytes, garageAt(bytes, slot), true);

export function garageRecord(bytes, slot) {
  const at = garageAt(bytes, slot);
  return bytes.slice(at, at + GARAGE.stride);
}

export function writeGarageSlot(bytes, slot, record) {
  const at = garageAt(bytes, slot);
  if (record.length !== GARAGE.stride) throw new SaveError('save.badValue');
  const out = bytes.slice();
  out.set(record, at);
  return out;
}

/** A changed copy of the profile with renewed checksums; `change` gets the copy and a view on it. */
export function editProfile(bytes, change) {
  checkProfile(bytes);
  const out = bytes.slice();
  change(out, view(out));
  const v = view(out);
  v.setUint32(0x14, eaCrc(out.subarray(DATA)), true);
  v.setUint32(0x18, eaCrc(out.subarray(0, 0x18)), true);
  checkProfile(out);
  return out;
}

function recordAt(group, slot) {
  const g = GROUPS[group];
  if (!g || !(slot >= 0 && slot < g.count)) throw new SaveError('save.noCar');
  return DATA + g.start + slot * g.stride;
}

/**
 * Returns a copy of the profile with one car changed. Only the given fields are written:
 * parts (ids), levels (10 numbers), uniques (10 flags), tunes (5 × 41 bytes), rating.
 */
export function writeCar(bytes, car, changes) {
  const at = recordAt(car.group, car.slot);
  return editProfile(bytes, (out) => patchRecord(out, at, car, changes));
}

/** Handle, filled and locked of one slot of the profile. */
export const readSlot = (bytes, group, slot) => slotState(bytes, recordAt(group, slot), group === 'career');

/** A copy of the whole record of a slot. */
export function slotRecord(bytes, group, slot) {
  const at = recordAt(group, slot);
  return bytes.slice(at, at + GROUPS[group].stride);
}

/** Replaces the whole record of a slot. */
export function writeSlot(bytes, group, slot, record) {
  const at = recordAt(group, slot);
  if (record.length !== GROUPS[group].stride) throw new SaveError('save.badValue');
  return editProfile(bytes, (out) => out.set(record, at));
}

/** Makes the career drive `handle` if it has no car yet. */
export function driveFirstCar(bytes, handle) {
  if (bytes[DATA + HAS_CAR_AT]) return bytes;
  return editProfile(bytes, (out, v) => {
    out[DATA + HAS_CAR_AT] = 1;
    v.setUint32(DATA + CAR_AT, handle, true);
  });
}

/** Points everything that remembers the car `gone` (career car, last used car) to `instead`. */
export function redirectCar(bytes, gone, instead) {
  return editProfile(bytes, (out, v) => {
    for (let at = DATA + CARS_SIZE; at + 4 <= out.length; at++) if (v.getUint32(at, true) === gone) v.setUint32(at, instead, true);
  });
}

export const stockHandle = (bytes) => view(bytes).getUint32(DATA + STOCK_HANDLE, true);

/** The stock rating this profile's own game data gives a car type, or null if its list has none. */
export function stockRating(bytes, typeIndex) {
  const v = view(bytes);
  const count = Math.min(48, v.getUint32(DATA + STOCK_COUNT, true));
  for (let i = 0; i < count; i++) {
    const at = DATA + i * STOCK_ENTRY;
    if (v.getUint32(at + 20, true) === typeIndex) return v.getFloat32(at + 8, true) || null;
  }
  return null;
}

/** The career bank. */
export const readMoney = (bytes) => view(bytes).getInt32(DATA + MONEY_AT, true);

export function writeMoney(bytes, money) {
  if (!Number.isInteger(money) || money < 0 || money > MAX_MONEY) throw new SaveError('save.badValue');
  return editProfile(bytes, (out, v) => v.setInt32(DATA + MONEY_AT, money, true));
}

/** The same for a car in GARAGE.DAT (that file carries no checksum). */
export function writeGarageCar(bytes, car, changes) {
  if (garageKind(bytes) !== car.group || !car.group.startsWith('extra')) throw new SaveError('save.noCar');
  const out = bytes.slice();
  patchRecord(out, GARAGE.start + car.slot * GARAGE.stride, car, changes);
  return out;
}
