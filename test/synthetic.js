// Artificial savegames with the layout of the game; no player data involved.
import { CARS_SIZE, DATA, eaCrc, GROUPS, PROFILE_SIZE } from '../src/save/profile.js';
import { emptyRecord, nameHash } from '../src/save/records.js';
import { writeZip, zipCrc } from '../src/save/zip.js';

export const STOCK_HANDLE = 0x959b1e16;
export const handleOf = (slot) => nameHash(`CAREER_SLOT_${slot}`);

export function reseal(bytes) {
  const v = new DataView(bytes.buffer);
  v.setUint32(0x10, eaCrc(bytes.subarray(0x1c, 0x24)), true);
  v.setUint32(0x14, eaCrc(bytes.subarray(DATA)), true);
  v.setUint32(0x18, eaCrc(bytes.subarray(0, 0x18)), true);
  return bytes;
}

/** A profile around the given cars part (39230 bytes). */
export function wrapCars(cars, { money = 0, driven = 0 } = {}) {
  const bytes = new Uint8Array(PROFILE_SIZE);
  const v = new DataView(bytes.buffer);
  const dataSize = PROFILE_SIZE - DATA;
  [0x4d433032, PROFILE_SIZE, 8, dataSize].forEach((value, i) => v.setUint32(i * 4, value, true));
  v.setUint32(0x1c, 0x10d, true);
  v.setUint32(0x20, dataSize, true);
  bytes.set([...'TESTER'].map((c) => c.charCodeAt(0)), DATA + 0xd201);
  bytes.set(cars.subarray(0, CARS_SIZE), DATA);
  v.setInt32(DATA + 0xa146, money, true);
  if (driven) {
    bytes[DATA + 0xad5a] = 1;
    v.setUint32(DATA + 0xad5b, driven, true);
  }
  return reseal(bytes);
}

/**
 * A profile with free slots (career slots from `locked` on are locked) and the listed cars:
 * { group, slot, carId, parts?, levels? }. The career drives its first car.
 */
export function makeProfile(cars, { locked = 5, money = 0 } = {}) {
  const part = new Uint8Array(CARS_SIZE);
  new DataView(part.buffer).setUint32(4, STOCK_HANDLE, true);
  const at = (group, slot) => GROUPS[group].start + slot * GROUPS[group].stride;
  for (const group of ['career', 'myCars']) {
    for (let slot = 0; slot < GROUPS[group].count; slot++) {
      part.set(emptyRecord({ handle: handleOf(slot), career: group === 'career', locked: slot >= locked }), at(group, slot));
    }
  }
  let driven = 0;
  for (const { group, slot, carId, parts = [], levels = [] } of cars) {
    const v = new DataView(part.buffer, at(group, slot));
    const body = at(group, slot) + 20;
    const handle = group === 'career' ? handleOf(slot) : nameHash(`TUNED_CAR_${slot}`);
    v.setUint32(4, handle, true);
    v.setFloat32(8, 123.5, true);
    v.setUint32(12, 1, true);
    v.setUint32(20, 1, true);
    if (group === 'career') part.set([0, 1], at(group, slot) + 0x430);
    new DataView(part.buffer).setUint32(body + 8, nameHash(carId), true);
    for (const id of parts) part[body + 0x304 + id] = 1;
    levels.forEach((level, i) => new DataView(part.buffer).setFloat32(body + 0x2b4 + i * 4, level, true));
    if (group === 'career') driven ||= handle;
  }
  return wrapCars(part, { money, driven });
}

/** GARAGE.DAT with five free slots (6-10), bound to nothing yet. */
export function makeGarage() {
  const stride = GROUPS.career.stride;
  const out = new Uint8Array(32 + 5 * stride);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x4147324e, true);
  v.setUint32(4, 1, true);
  for (let i = 0; i < 5; i++) out.set(emptyRecord({ handle: handleOf(5 + i), career: true }), 32 + i * stride);
  return out;
}

/** GARAGE2.DAT with ten free slots (11-20), magic N2G2. */
export function makeGarage2() {
  const stride = GROUPS.career.stride;
  const out = new Uint8Array(32 + 10 * stride);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x3247324e, true);
  v.setUint32(4, 1, true);
  for (let i = 0; i < 10; i++) out.set(emptyRecord({ handle: handleOf(10 + i), career: true }), 32 + i * stride);
  return out;
}

/** MODPARTS.DAT: its head and one entry per handle. */
export function makeModParts(handles) {
  const out = new Uint8Array(16 + (handles.length + 1) * 32);
  const v = new DataView(out.buffer);
  [0x504d324e, 1, handles.length + 1, 7].forEach((value, i) => v.setUint32(i * 4, value, true));
  [0x4448504d, 0x1234, 7, 0, 0, 0, 0, 3].forEach((value, i) => v.setUint32(16 + i * 4, value, true));
  handles.forEach((handle, n) => [handle, 1, 2, 3, 4, 5, 6, 0].forEach((value, i) => v.setUint32(48 + n * 32 + i * 4, value, true)));
  return out;
}

/** A backup ZIP in the shape nfsu2.xyz writes. `files` maps names in the profile folder to bytes. */
export async function makeZip(files) {
  const entry = (name, data) => {
    const nameBytes = new TextEncoder().encode(name);
    return { name, nameBytes, flags: 0, method: 0, time: 0, crc: zipCrc(data), size: data.length, data };
  };
  return writeZip(Object.entries(files).map(([name, data]) => entry(`NFS Underground 2/TESTER/${name}`, data)));
}
