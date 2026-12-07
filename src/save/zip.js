// Just enough ZIP for save backups (nfsu2.xyz exports one): list, read, replace some files.
// Files that are not replaced keep their original compressed bytes.
import { SaveError } from './errors.js';

const MAX_FILE = 16 * 1024 * 1024;
const MAX_ENTRIES = 2000;

const u16 = (v, o) => v.getUint16(o, true);
const u32 = (v, o) => v.getUint32(o, true);
const dataView = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export const isZip = (bytes) => bytes.length > 22 && bytes[0] === 0x50 && bytes[1] === 0x4b;

export function readZip(bytes) {
  const v = dataView(bytes);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (u32(v, i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new SaveError('save.badZip');
  const count = u16(v, end + 10);
  let at = u32(v, end + 16);
  if (count > MAX_ENTRIES || at === 0xffffffff) throw new SaveError('save.badZip');
  const entries = [];
  const utf8 = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || u32(v, at) !== 0x02014b50) throw new SaveError('save.badZip');
    const flags = u16(v, at + 8);
    const method = u16(v, at + 10);
    const time = u32(v, at + 12);
    const crc = u32(v, at + 16);
    const packed = u32(v, at + 20);
    const size = u32(v, at + 24);
    const nameLength = u16(v, at + 28);
    const next = at + 46 + nameLength + u16(v, at + 30) + u16(v, at + 32);
    const local = u32(v, at + 42);
    const nameBytes = bytes.slice(at + 46, at + 46 + nameLength);
    if (flags & 1 || (method !== 0 && method !== 8) || u32(v, local) !== 0x04034b50) throw new SaveError('save.badZip');
    const start = local + 30 + u16(v, local + 26) + u16(v, local + 28);
    if (start + packed > bytes.length) throw new SaveError('save.badZip');
    entries.push({ name: utf8.decode(nameBytes), nameBytes, flags, method, time, crc, size, data: bytes.subarray(start, start + packed) });
    at = next;
  }
  return entries;
}

async function pipe(bytes, stream, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) { await reader.cancel(); throw new SaveError('save.tooLarge'); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const chunk of chunks) { out.set(chunk, o); o += chunk.length; }
  return out;
}

export async function unpack(entry) {
  if (entry.size > MAX_FILE) throw new SaveError('save.tooLarge');
  const out = entry.method === 0 ? entry.data.slice() : await pipe(entry.data, new DecompressionStream('deflate-raw'), MAX_FILE);
  if (out.length !== entry.size || zipCrc(out) !== entry.crc) throw new SaveError('save.badZip');
  return out;
}

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function zipCrc(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A file for `writeZip` that is not in the archive yet; `time` is the DOS time of a neighbouring file. */
export function newEntry(name, content, time = 0) {
  return { name, nameBytes: new TextEncoder().encode(name), flags: 0, method: 0, time, crc: zipCrc(content), size: content.length, data: content };
}

/** Builds a new archive; `replaced` maps entry names to their new content. */
export async function writeZip(entries, replaced = new Map()) {
  const files = [];
  for (const entry of entries) {
    const content = replaced.get(entry.name);
    if (!content) { files.push(entry); continue; }
    const data = await pipe(content, new CompressionStream('deflate-raw'), MAX_FILE);
    files.push({ ...entry, method: 8, data, crc: zipCrc(content), size: content.length });
  }
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const flags = f.flags & 0x800; // keep only "name is UTF-8"; sizes are known up front
    const local = new Uint8Array(30 + f.nameBytes.length);
    const l = dataView(local);
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, flags, true); l.setUint16(8, f.method, true);
    l.setUint32(10, f.time, true); l.setUint32(14, f.crc, true); l.setUint32(18, f.data.length, true); l.setUint32(22, f.size, true);
    l.setUint16(26, f.nameBytes.length, true);
    local.set(f.nameBytes, 30);
    const head = new Uint8Array(46 + f.nameBytes.length);
    const c = dataView(head);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, flags, true); c.setUint16(10, f.method, true);
    c.setUint32(12, f.time, true); c.setUint32(16, f.crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.size, true);
    c.setUint16(28, f.nameBytes.length, true); c.setUint32(42, offset, true);
    head.set(f.nameBytes, 46);
    parts.push(local, f.data);
    central.push(head);
    offset += local.length + f.data.length;
  }
  const centralSize = central.reduce((a, b) => a + b.length, 0);
  const tail = new Uint8Array(22);
  const t = dataView(tail);
  t.setUint32(0, 0x06054b50, true); t.setUint16(8, files.length, true); t.setUint16(10, files.length, true);
  t.setUint32(12, centralSize, true); t.setUint32(16, offset, true);
  return new Uint8Array(await new Blob([...parts, ...central, tail]).arrayBuffer());
}
