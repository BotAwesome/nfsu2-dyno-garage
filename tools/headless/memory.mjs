// Reads the memory snapshot of the game (format: see snapshot.c).
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SNAPSHOT = fileURLToPath(new URL('./data/speed2.snapshot', import.meta.url));

export function openMemory(path = SNAPSHOT) {
  const file = openSync(path, 'r');
  const size = fstatSync(file).size;
  const head = Buffer.alloc(12);
  const regions = [];
  for (let at = 8; at + 12 <= size;) {
    readSync(file, head, 0, 12, at);
    const region = { base: head.readUInt32LE(0), size: head.readUInt32LE(4), at: at + 12 };
    regions.push(region);
    at += 12 + region.size;
  }
  const read = (address, length) => {
    const region = regions.find((r) => address >= r.base && address + length <= r.base + r.size);
    if (!region) throw new Error(`the snapshot does not hold ${address.toString(16)}`);
    const out = Buffer.alloc(length);
    readSync(file, out, 0, length, region.at + address - region.base);
    return out;
  };
  return { read, u32: (address) => read(address, 4).readUInt32LE(0), close: () => closeSync(file) };
}
