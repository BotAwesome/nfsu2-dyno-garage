// NFSU2 PC profile ("MC02", 54 966 bytes). Layout taken from the serializer in speed2.exe
// (FUN_0052a280 and FUN_005166b0) and checked against real saves. Only car fields are written,
// everything else stays byte for byte, and the three checksums are renewed.
import { SaveError } from './errors.js';
import { nameHash, patchRecord, readRecord } from './records.js';

export { SaveError } from './errors.js';
export { nameHash, PART_COUNT, TUNE_MODES, TUNE_SIZE } from './records.js';

export const PROFILE_SIZE = 54966;
const MAGIC = 0x4d433032;
const VERSION = 0x10d;
const DATA = 0x24;
const NAME_AT = 0xd201;

/** Car blocks inside the data part: offset of the first record, record stride, count. */
export const GROUPS = {
  career: { start: 0x5844, stride: 0x7f2, count: 5 },
  myCars: { start: 0x484, stride: 0x430, count: 20 },
};
/** nfsu2.xyz keeps career cars beyond the five original slots in GARAGE.DAT: same records. */
const GARAGE = { magic: 0x4147324e, start: 0x20, stride: 0x7f2 };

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

export function isGarageFile(bytes) {
  return bytes.length > GARAGE.start && view(bytes).getUint32(0, true) === GARAGE.magic && (bytes.length - GARAGE.start) % GARAGE.stride === 0;
}

export function readGarageCars(bytes, carIds) {
  if (!isGarageFile(bytes)) return [];
  return readBlock(bytes, hashes(carIds), 'extra', GARAGE.start, GARAGE.stride, (bytes.length - GARAGE.start) / GARAGE.stride);
}

/**
 * Returns a copy of the profile with one car changed. Only the given fields are written:
 * parts (ids), levels (10 numbers), uniques (10 flags), tunes (5 × 41 bytes), rating.
 */
export function writeCar(bytes, car, changes) {
  checkProfile(bytes);
  const g = GROUPS[car.group];
  if (!g || !(car.slot >= 0 && car.slot < g.count)) throw new SaveError('save.noCar');
  const out = bytes.slice();
  patchRecord(out, DATA + g.start + car.slot * g.stride, car, changes);
  const v = view(out);
  v.setUint32(0x14, eaCrc(out.subarray(DATA)), true);
  v.setUint32(0x18, eaCrc(out.subarray(0, 0x18)), true);
  checkProfile(out);
  return out;
}

/** The same for a car in GARAGE.DAT (that file carries no checksum). */
export function writeGarageCar(bytes, car, changes) {
  if (!isGarageFile(bytes) || car.group !== 'extra') throw new SaveError('save.noCar');
  const out = bytes.slice();
  patchRecord(out, GARAGE.start + car.slot * GARAGE.stride, car, changes);
  return out;
}
