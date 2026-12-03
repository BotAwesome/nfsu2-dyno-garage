// Reads the visual parts of every car out of the unmodified part database and writes the planner's data:
// part keys, names, colours and which car gets what. Read only on the game; no model or texture data.
// Usage: node tools/extract_planner.mjs ["C:/Games/NFSU 2"]
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as nfs from '../src/planner/game/nfs.js';
import { extend } from '../src/planner/keys.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const game = (process.argv[2] ?? `${root}..`).replace(/\\/g, '/').replace(/\/$/, '');
const stock = JSON.parse(readFileSync(`${root}src/data/stockcars.json`, 'utf8'));
const cars = Object.keys(stock);

const SHARED = ['PAINT', 'VINYL', 'DECAL', 'NEON', 'WINDOW_TINT', 'HYDRAULICS', 'CUSTOM_HUD', 'AUDIO', 'WHEELS', 'BRAKES', 'EXHAUST',
  'ROOF', 'PLATES', 'SPOILER', 'SPOILER_HATCH', 'SPOILER_SUV', 'MIRRORS_BODY', 'MIRRORS_POST', 'MIRRORS_SUV', 'MIRRORS_HUMMER'];
// Collections the game names only by hash.
const UNNAMED = { 0xdacd9fff: 'CALIPER_PAINT', 0x0f030942: 'RIM_PAINT', 0x4474ec35: 'CABIN_NEON', 0xa7e1b34d: 'HEADLIGHT_COLOUR',
  0xf3f87823: 'DOORS', 0x3ac3ffb1: 'NOS_PURGE', 0x596ab315: 'GAUGE_COLOUR', 0xef9931bb: 'CARBON', 0xa6e1b733: 'SPINNERS' };

const bytes = new Uint8Array(readFileSync(`${game}/GLOBAL/GLOBALB.BUN`));
const chunk = Object.fromEntries(nfs.walk(bytes).map((c) => [c.id, c]));
const u16 = (at) => bytes[at] | (bytes[at + 1] << 8);
const known = new Map([...SHARED, ...cars].map((n) => [nfs.nameHash(n), n]));
for (const [hash, name] of Object.entries(UNNAMED)) known.set(Number(hash), name);
const collectionName = (hash) => known.get(hash) ?? null;
const collections = Array.from({ length: chunk[0x3460b].size / 4 }, (_, i) => collectionName(nfs.u32(bytes, chunk[0x3460b].at + i * 4)));
const text = (offset) => {
  const from = chunk[0x34606].at + offset * 4;
  return String.fromCharCode(...bytes.subarray(from, bytes.indexOf(0, from)));
};
const A = Object.fromEntries(['RED', 'GREEN', 'BLUE', 'TEXTURE', 'BRAND_NAME', 'OUTER_RADIUS', 'INNER_RADIUS'].map((n) => [n, nfs.nameHash(n)]));
const DECAL_COUNT = 0xa77bdcfa;
const DECAL_PICTURE = nfs.nameHash('NAME');
const TEXTURE_NAME = nfs.nameHash('TEXTURE_NAME');
function attributes(list) {
  if (list === 0xffff) return new Map();
  const at = chunk[0x3460c].at + list * 2;
  return new Map(Array.from({ length: u16(at) }, (_, k) => {
    const pair = chunk[0x34605].at + u16(at + 2 + k * 2) * 8;
    return [nfs.u32(bytes, pair), nfs.u32(bytes, pair + 4)];
  }));
}
const table = chunk[0x34604];
const parts = [];
for (let at = table.at; at + 14 <= table.at + table.size; at += 14) {
  parts.push({ key: nfs.u32(bytes, at), cls: bytes[at + 4], level: bytes[at + 5] >> 5, collection: collections[bytes[at + 7]], name: text(u16(at + 8)).trim(), a: attributes(u16(at + 10)) });
}

// Which collection a key slot of a car takes its parts from: a default per slot, then exceptions per car.
const SLOT_COUNT = 170;
const slotChunk = chunk[0x34607];
const word = (i) => nfs.u32(bytes, slotChunk.at + i * 4);
const slotCollections = Array.from({ length: SLOT_COUNT }, (_, s) => [word(2 * s), word(2 * s + 1)].map(collectionName).filter(Boolean));
const exceptions = {};
for (let i = SLOT_COUNT * 2; i + 3 < slotChunk.size / 4; i += 4) {
  const car = collectionName(word(i));
  const shared = collectionName(word(i + 3));
  if (car && shared) (exceptions[car] ??= {})[word(i + 1)] = shared;
}
const groupOf = (car, slot) => exceptions[car]?.[slot] ?? slotCollections[slot].find((c) => SHARED.includes(c));

// The model files, to leave out choices a car has no model for.
const models = new Map();
const folders = [...cars, 'AUDIO', 'BRAKES', 'EXHAUST', 'ROOF', 'PLATES', 'SPINNER', 'SPOILER', 'SPOILER_HATCH', 'SPOILER_SUV', 'WHEELS', 'MIRRORS_BODY', 'MIRRORS_POST', 'MIRRORS_SUV', 'MIRRORS_HUMMER'];
for (const folder of folders) {
  if (!existsSync(`${game}/CARS/${folder}`)) continue;
  for (const file of readdirSync(`${game}/CARS/${folder}`).filter((f) => /^GEOMETRY.*\.BIN$/i.test(f))) {
    for (const key of nfs.geometry(new Uint8Array(readFileSync(`${game}/CARS/${folder}/${file}`))).entries.keys()) models.set(key, `${folder}/${file}`);
  }
}
const SUFFIXES = ['_A', '_B', '_LEFT_A'];
const modelFile = (key) => {
  const suffix = SUFFIXES.find((s) => models.has(extend(key, s)));
  return suffix ? models.get(extend(key, suffix)) : null;
};

const colour = (a) => (a.has(A.RED) ? [A.RED, A.GREEN, A.BLUE].map((n) => Math.min(a.get(n) ?? 0, 255).toString(16).padStart(2, '0')).join('') : null);
const byKey = new Map(parts.map((p) => [p.key, p]));
const brands = new Map(['5ZIGEN', 'ADVAN', 'ARTI', 'AVUS', 'AXIS', 'BBS', 'BLITZ', 'DAVIN', 'DONZ', 'ENKEI', 'FOXX', 'GIANELLE', 'GIOVANNA', 'HART', 'KAIZER', 'KONIG', 'LEXANI', 'LOWENHART', 'MOMO', 'NFSU', 'OASIS', 'OEM', 'OZ', 'RACINGHART', 'RAYS', 'ROJA', 'ROTA', 'SPARCO', 'SPINNER', 'STREETSPIN', 'VEILSIDE', 'VOLK', 'WELDWHEEL', 'WORK'].map((n) => [nfs.nameHash(n), n]));

const shared = {};
for (const name of [...SHARED, ...Object.values(UNNAMED)]) {
  const list = [];
  const mirrors = name.startsWith('MIRRORS_');
  for (const p of parts.filter((x) => x.collection === name)) {
    const entry = { k: p.key, c: p.cls, n: p.name };
    if (p.level) entry.l = p.level;
    const rgb = colour(p.a);
    if (rgb) entry.rgb = rgb;
    if (p.a.has(A.TEXTURE)) entry.t = text(p.a.get(A.TEXTURE));
    // A decal names its pictures by the hash of their common name.
    if (name === 'DECAL' && p.a.has(DECAL_PICTURE)) entry.h = p.a.get(DECAL_PICTURE);
    if (name === 'WHEELS') {
      const file = modelFile(p.key);
      if (!file) continue;
      entry.f = file.replace(/^.*GEOMETRY_?|\.BIN$/g, '');
      entry.o = p.a.get(A.OUTER_RADIUS);
      entry.i = p.a.get(A.INNER_RADIUS);
      entry.b = brands.get(p.a.get(A.BRAND_NAME)) ?? entry.f;
    }
    // The shared mirrors come in model order: styles 01..20, then the same in carbon.
    if (mirrors) {
      const index = list.length;
      entry.m = `${String((index % 20) + 1).padStart(2, '0')}${index >= 20 ? '_CF' : ''}`;
    }
    list.push(entry);
  }
  // A carbon version is named "<name>_CF" after the part it copies.
  const keys = new Set(list.map((e) => e.k));
  const carbonOf = new Map(list.map((e) => [extend(e.k, '_CF'), e.k]).filter(([k]) => keys.has(k)));
  for (const e of list) if (carbonOf.has(e.k)) e.cf = carbonOf.get(e.k);
  shared[name] = list;
}

// Vinyls a car has no picture for.
const noVinyl = {};
for (const car of cars) {
  const pictures = nfs.textures(new Uint8Array(readFileSync(`${game}/CARS/${car}/VINYLS.BIN`))).entries;
  noVinyl[car] = shared.VINYL.filter((v) => !v.t || v.t.startsWith('DEBUG') || !pictures.has(nfs.nameHash(`${car}_${v.t}`))).map((v) => v.k);
}
const nowhere = new Set(noVinyl[cars[0]].filter((k) => cars.every((car) => noVinyl[car].includes(k))));
shared.VINYL = shared.VINYL.filter((v) => !nowhere.has(v.k));

// The classes of a car's own collection the planner offers.
const OWN = [0, 1, 2, 5, 6, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 30, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 60];
const NEEDS_MODEL = new Set([1, 2, 6, 9, 11, 14, 15]);
// Wheel positions (x forward, y left, z up) and the tyre size the car takes, from the car type table.
// The game offers the rims of that size.
const wheelPlaces = {};
const tyres = {};
const typeTable = chunk[0x34600];
const floats = new DataView(bytes.buffer, bytes.byteOffset);
for (let at = typeTable.at + (typeTable.size % 0x890); at + 0x890 <= typeTable.at + typeTable.size; at += 0x890) {
  const name = String.fromCharCode(...bytes.subarray(at, at + 32)).split('\0')[0];
  tyres[name] = bytes[at + 0xdc];
  wheelPlaces[name] = [0, 1, 2, 3].map((k) => [0, 4, 8].map((o) => Math.round(floats.getFloat32(at + 0x120 + k * 0x30 + o, true) * 1000) / 1000));
}

const result = {};
for (const car of cars) {
  const mine = parts.filter((p) => p.collection === car);
  const keys = new Set(mine.map((p) => p.key));
  const carbonOf = new Map(mine.map((p) => [extend(p.key, '_CF'), p.key]).filter(([k]) => keys.has(k)));
  const stockKeys = new Set(stock[car].keys);
  const list = [];
  for (const p of mine) {
    if (!OWN.includes(p.cls)) continue;
    const base = carbonOf.get(p.key);
    const entry = { k: p.key, c: p.cls, n: p.name.replace(/ CARBON FIBRE$/, '') };
    if (p.level) entry.l = p.level;
    if (base !== undefined) entry.cf = base;
    if (p.a.has(DECAL_COUNT)) entry.d = p.a.get(DECAL_COUNT);
    // Lamps carry the name of their pictures.
    if ((p.cls === 14 || p.cls === 15) && p.a.has(TEXTURE_NAME)) entry.tx = p.a.get(TEXTURE_NAME);
    if (p.cls === 6) {
      const kit = [1, 2, 3, 4, 5].find((n) => nfs.nameHash(`${car}_KITW0${n}_BODY`) === p.key);
      if (kit) entry.w = kit;
    }
    if (p.cls >= 17 && p.cls <= 22) entry.w = Number(p.name.match(/(\d)$/)?.[1] ?? 0);
    if (p.cls >= 44 && p.cls <= 47) {
      const side = { 44: 'LEFT_DOOR', 45: 'RIGHT_DOOR', 46: 'LEFT_QUARTER', 47: 'RIGHT_QUARTER' }[p.cls];
      const kit = [1, 2, 3, 4].find((n) => ['MEDIUM', 'SMALL'].some((size) => nfs.nameHash(`${car}_WIDE${n}_DECAL_${side}_RECT_${size}`) === p.key));
      if (kit) entry.w = kit;
    }
    if (NEEDS_MODEL.has(p.cls) && !stockKeys.has(p.key) && !modelFile(base ?? p.key) && !(p.cls === 6 && !entry.w)) continue;
    list.push(entry);
  }
  const rim = tyres[car];
  const lacks = noVinyl[car].filter((k) => !nowhere.has(k));
  result[car] = { spoiler: groupOf(car, 12), mirrors: groupOf(car, 32), rim, wheels: wheelPlaces[car], ...(lacks.length && { noVinyl: lacks }), parts: list };
}

const out = {
  source: { file: 'GLOBAL/GLOBALB.BUN', sha256: createHash('sha256').update(bytes).digest('hex') },
  shared,
  cars: result,
};
writeFileSync(`${root}src/data/planner.json`, `${JSON.stringify(out)}\n`);
console.log('planner.json', (JSON.stringify(out).length / 1024).toFixed(0), 'KB');
console.table(Object.fromEntries(Object.entries(shared).map(([k, v]) => [k, v.length])));
for (const car of ['240SX', 'HUMMER', 'PEUGOT106', 'MIATA']) {
  const c = result[car];
  const per = {};
  for (const p of c.parts) per[p.c] = (per[p.c] ?? 0) + 1;
  console.log(car, c.spoiler, c.mirrors, 'rim', c.rim, JSON.stringify(per), 'wide', c.parts.filter((p) => p.c === 6).map((p) => p.w ?? 0).join(''), 'decal kits', [...new Set(c.parts.filter((p) => p.c === 44).map((p) => p.w))].join(''));
}
