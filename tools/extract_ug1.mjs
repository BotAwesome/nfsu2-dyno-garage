// Reads the Underground 1 vinyls and spoilers of nfsu2.xyz (VINYLPACKS/UG1VINYLS.DAT, MODPACKS/UG1SPOILERS.DAT)
// and writes src/data/ug1.json: names, part keys and which cars get them. No model or texture data.
// Local use only, like newcars.json: the mods' licence asks for the author's approval before a release.
// Usage: node tools/extract_ug1.mjs <folder with UG1VINYLS.DAT and UG1SPOILERS.DAT>
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { nameHash } from '../src/planner/game/nfs.js';

const root = fileURLToPath(new URL('../', import.meta.url));
if (!process.argv[2]) throw new Error('Usage: node tools/extract_ug1.mjs <folder with UG1VINYLS.DAT and UG1SPOILERS.DAT>');
const dir = process.argv[2].replace(/\\/g, '/').replace(/\/$/, '');
const planner = JSON.parse(readFileSync(`${root}src/data/planner.json`, 'utf8'));
const newcars = JSON.parse(readFileSync(`${root}src/data/newcars.json`, 'utf8'));
const known = new Set([...Object.keys(planner.cars), ...Object.keys(newcars.cars)]);

const read = (name) => {
  const bytes = new Uint8Array(readFileSync(`${dir}/${name}`));
  return { bytes, dv: new DataView(bytes.buffer) };
};
const text = (bytes, at, size) => String.fromCharCode(...bytes.subarray(at, at + size)).split('\0')[0];
const magic = (bytes) => text(bytes, 0, 4);

// UG1VINYLS.DAT: U1VL, version, ?, car count; vinyl count at 16; 32 bytes per car (name), then 64 bytes per vinyl:
// part name (24), texture name (24), category u16, 1, level, ?, kind u32 (16; 64 for the uniques), car bits u32, 0.
// The game adds each as a vinyl part whose key is the hash of its part name (as the game's own vinyls).
const CATEGORY = { 0: 'tear', 2: 'stripe', 4: 'liquid', 6: 'modern', 8: 'flame', 10: 'lightning', 12: 'flag', 16: 'tribal', 18: 'wild', 26: 'unique' };
const vinyls = [];
const vinylCars = [];
{
  const { bytes, dv } = read('UG1VINYLS.DAT');
  if (magic(bytes) !== 'U1VL') throw new Error('UG1VINYLS.DAT: not a U1VL file');
  const carCount = dv.getUint32(12, true);
  const count = dv.getUint32(16, true);
  const cars = Array.from({ length: carCount }, (_, i) => text(bytes, 32 + 32 * i, 24));
  vinylCars.push(...cars);
  const first = 32 + 32 * carCount;
  if (first + 64 * count !== bytes.length) throw new Error('UG1VINYLS.DAT: sizes do not add up');
  for (const car of cars) if (!known.has(car)) throw new Error(`UG1VINYLS.DAT: unknown car ${car}`);
  for (let i = 0; i < count; i++) {
    const at = first + 64 * i;
    const name = text(bytes, at, 24);
    const texture = text(bytes, at + 24, 24);
    const category = dv.getUint16(at + 48, true);
    const level = bytes[at + 51];
    const bits = dv.getUint32(at + 56, true);
    const on = cars.filter((_, n) => bits & (1 << n));
    // The game's Underground Hood group holds the UG1_HOOD parts (their textures are named TEAR 1..10).
    const group = name.startsWith('UG1_HOOD') ? 'hoodArt' : CATEGORY[category] ?? 'promo';
    // Shown by its texture name; its pictures are <CAR>_<part name> (and _MASK) in nfsu2.xyz's vinyl packs.
    const entry = { k: nameHash(name), c: 50, n: texture, t: name, g: group };
    if (level) entry.l = level;
    if (on.length < cars.length) entry.cars = on;
    vinyls.push(entry);
  }
}

// UG1SPOILERS.DAT: U1SP, version, 0, count; size of SPOILER_HATCH/GEOMETRY_UG1.BIN at 16; from 32 64 bytes per spoiler:
// part key, car (name hash), the game's hatch spoiler it is copied from, flags u16 (level << 5, 0x100 carbon),
// UG1 style number, car's group number, four model keys (_A.._D), name (32).
const spoilers = {};
{
  const { bytes, dv } = read('UG1SPOILERS.DAT');
  if (magic(bytes) !== 'U1SP') throw new Error('UG1SPOILERS.DAT: not a U1SP file');
  const count = dv.getUint32(12, true);
  if (32 + 64 * count !== bytes.length) throw new Error('UG1SPOILERS.DAT: sizes do not add up');
  const byHash = new Map([...known].map((car) => [nameHash(car), car]));
  for (let i = 0; i < count; i++) {
    const at = 32 + 64 * i;
    const car = byHash.get(dv.getUint32(at + 4, true));
    if (!car) throw new Error(`UG1SPOILERS.DAT: entry ${i} names no known car`);
    const flags = dv.getUint16(at + 12, true);
    const entry = { k: dv.getUint32(at, true), c: 12, n: text(bytes, at + 32, 32), from: dv.getUint32(at + 8, true) };
    const level = (flags & 0xff) >> 5;
    if (level) entry.l = level;
    (spoilers[car] ??= []).push(entry);
  }
}

// The car bits of a vinyl name the file's cars (the eighteen of Underground 1): all bits set means all of those, not
// every car. The other cars have no UG1 pictures in their vinyl packs.
writeFileSync(`${root}src/data/ug1.json`, `${JSON.stringify({ source: 'UG1VINYLS.DAT and UG1SPOILERS.DAT of nfsu2.xyz', vinylCars, vinyls, spoilers })}\n`);
const per = {};
for (const v of vinyls) per[v.g] = (per[v.g] ?? 0) + 1;
console.log('vinyls', vinyls.length, JSON.stringify(per));
for (const [car, list] of Object.entries(spoilers)) console.log('spoilers', car, list.map((s) => s.n).join(', '));
