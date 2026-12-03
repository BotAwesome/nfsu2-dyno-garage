// Writes src/data/career.json: the events, photo goals, shops and stages of the career, as the
// running game holds them (the tables of its career data file).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openMemory } from './memory.mjs';

const OUT = fileURLToPath(new URL('../../src/data/career.json', import.meta.url));

// Address of the pointer to each table, of its number of entries, and the size of one entry.
const TABLES = {
  events: [0x8383e0, 0x8383e4, 0x88],
  shops: [0x8383f0, 0x8383f4, 0xa0],
  photos: [0x83840c, 0x838408, 0x40],
  stages: [0x83841c, 0x838418, 0x50],
};

export function readCareerData() {
  const memory = openMemory();
  const table = ([at, count, stride], pick) => {
    const base = memory.u32(at);
    return Array.from({ length: memory.u32(count) }, (_, i) => pick(memory.read(base + i * stride, stride)));
  };
  const data = {
    // [hash, stage, kind, special]
    events: table(TABLES.events, (e) => [e.readUInt32LE(8), e[0x37], e[0x34], e[0x0d] === 1 ? 1 : 0]),
    // [hash, type, to be discovered, kind of lock, stage, what the lock asks for]
    shops: table(TABLES.shops, (s) => [s.readUInt32LE(0x38), s[0x50], s[0x51] ? 1 : 0, s[0x9c], s.readInt8(0x9d), s.readUInt32LE(0x74)]),
    // photo goals: hash
    photos: table(TABLES.photos, (p) => p.readUInt32LE(0x20)),
    // per stage: the event that ends it
    stages: table(TABLES.stages, (s) => s.readUInt32LE(0x28)),
  };
  const ids = table(TABLES.stages, (s) => s[0]);
  if (ids.some((id, i) => id !== i)) throw new Error(`stages out of order: ${ids}`);
  memory.close();
  return data;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const data = readCareerData();
  writeFileSync(OUT, `${JSON.stringify(data)}\n`);
  console.log(Object.entries(data).map(([name, list]) => `${name}: ${list.length}`).join(', '));
}
