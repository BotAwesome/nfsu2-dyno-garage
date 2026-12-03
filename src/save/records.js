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
  if (Number.isFinite(changes.rating)) v.setFloat32(offset + 8, changes.rating, true);
}
