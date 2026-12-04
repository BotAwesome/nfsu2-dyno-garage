// The player's own garage (FRONTEND/PLATFORMS) as the game's car selection shows it: its models,
// which carry their light in the colour of every point, and their pictures. Read in memory only.

import * as nfs from './nfs.js';

const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n)).split('\0')[0];
const u16 = (b, at) => b[at] | (b[at + 1] << 8);
const padded = (b, chunk) => {
  let { at, size } = chunk;
  while (size >= 4 && nfs.u32(b, at) === 0x11111111) { at += 4; size -= 4; }
  return { at, size };
};

/** The pictures of an uncompressed texture pack inside a platform file, by key. */
export function platformTextures(b) {
  const chunks = nfs.walk(b);
  const out = new Map();
  for (let i = 0; i < chunks.length; i++) {
    if (chunks[i].id !== 0x33310001 || ascii(b, chunks[i].at, chunks[i].size).includes('EnvironmentMaps')) continue;
    const next = (id) => chunks.slice(i).find((c) => c.id === id);
    const info = next(0x33310004), formats = next(0x33310005), data = next(0x33320002);
    if (!info || !formats || !data) continue;
    const start = padded(b, data).at;
    for (let k = 0; (k + 1) * 124 <= info.size; k++) {
      // The record of a texture and of its format together are what a lone texture block ends with.
      const record = new Uint8Array(156);
      record.set(b.subarray(info.at + k * 124, info.at + (k + 1) * 124));
      record.set(b.subarray(formats.at + k * 32, formats.at + (k + 1) * 32), 124);
      const d = new DataView(record.buffer);
      const pixelAt = d.getUint32(48, true), paletteAt = d.getUint32(52, true), pixels = d.getUint32(56, true), palette = d.getUint32(60, true);
      const from = palette ? Math.min(pixelAt, paletteAt) : pixelAt;
      const to = Math.max(pixelAt + pixels, palette ? paletteAt + palette : 0);
      const block = new Uint8Array(to - from + 156);
      block.set(b.subarray(start + from, start + to));
      block.set(record, to - from);
      const picture = nfs.image(block);
      if (picture) out.set(nfs.u32(record, 36), picture);
    }
  }
  return out;
}

/**
 * The models of a platform file as groups of triangles: {part, position, uv, colour, texture}.
 * A point is 24 bytes: place, colour (blue, green, red, alpha), picture coordinates.
 */
export function platformModels(b) {
  const pictures = platformTextures(b);
  const groups = [];
  for (const model of nfs.walk(b).filter((c) => c.id === 0x80134010)) {
    const inside = nfs.walk(b, model.at, model.at + model.size);
    const of = (id) => inside.find((c) => c.id === id);
    const head = of(0x134011), keys = of(0x134012), table = of(0x134b02), points = of(0x134b01), corners = of(0x134b03);
    if (!head || !keys || !table || !points || !corners) continue;
    const part = ascii(b, head.at + 164, head.size - 164);
    const vertices = padded(b, points), records = padded(b, table);
    let indexAt = corners.at;
    while (u16(b, indexAt) === 0x1111) indexAt += 2;
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let r = records.at; r + 60 <= records.at + records.size; r += 60) {
      const count = nfs.u32(b, r + 12), first = nfs.u32(b, r + 52);
      if (!count || indexAt + (first + count) * 2 > corners.at + corners.size) continue;
      const position = new Float32Array(count * 3), uv = new Float32Array(count * 2), colour = new Float32Array(count * 4);
      let whole = true;
      for (let k = 0; k < count && whole; k++) {
        const v = vertices.at + u16(b, indexAt + (first + k) * 2) * 24;
        if (v + 24 > vertices.at + vertices.size) { whole = false; break; }
        position.set([d.getFloat32(v, true), d.getFloat32(v + 4, true), d.getFloat32(v + 8, true)], k * 3);
        colour.set([b[v + 14], b[v + 13], b[v + 12], b[v + 15]].map((c) => c / 255), k * 4);
        uv.set([d.getFloat32(v + 16, true), d.getFloat32(v + 20, true)], k * 2);
      }
      const texture = pictures.get(nfs.u32(b, keys.at + nfs.u32(b, r + 28) * 8));
      if (whole) groups.push({ part, position, uv, colour, texture: texture ?? null });
    }
  }
  return groups;
}
