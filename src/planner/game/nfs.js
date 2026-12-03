// Reads the car files of a Need for Speed Underground 2 installation. Runs in the browser and in Node.
// Nothing read here ever belongs in the project or leaves the computer.

const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
export const u32 = (bytes, at) => view(bytes).getUint32(at, true);
const ascii = (bytes) => String.fromCharCode(...bytes);
const text = (bytes) => ascii(bytes).split('\0')[0];

export function nameHash(name) {
  let h = 0xffffffff;
  for (let i = 0; i < name.length; i++) h = (Math.imul(h, 33) + name.charCodeAt(i)) >>> 0;
  return h;
}

/** All chunks as {id, at (content), size}, containers included. */
export function walk(data, at = 0, end = data.length, out = []) {
  const d = view(data);
  while (at + 8 <= end) {
    const id = d.getUint32(at, true);
    const size = d.getUint32(at + 4, true);
    if (at + 8 + size > end) break;
    out.push({ id, at: at + 8, size });
    if (id >= 0x80000000) walk(data, at + 8, at + 8 + size, out);
    at += 8 + size;
  }
  return out;
}

export function unJdlz(data) {
  const size = u32(data, 8);
  const out = new Uint8Array(size);
  let i = 16, o = 0, lit = 1, long = 1;
  while (i < data.length && o < size) {
    if (lit === 1) lit = data[i++] | 0x100;
    if (long === 1) long = data[i++] | 0x100;
    if (lit & 1) {
      let length, back;
      if (long & 1) {
        length = (data[i + 1] | ((data[i] & 0xf0) << 4)) + 3;
        back = (data[i] & 0x0f) + 1;
      } else {
        back = (data[i + 1] | ((data[i] & 0xe0) << 3)) + 17;
        length = (data[i] & 0x1f) + 3;
      }
      i += 2;
      for (let k = Math.min(length, size - o); k > 0; k--, o++) out[o] = out[o - back];
      long >>= 1;
    } else out[o++] = data[i++];
    lit >>= 1;
  }
  if (o !== size) throw new Error(`JDLZ ends at ${o} of ${size}`);
  return out;
}

/** EA's Huffman packing ("HUFF" block holding a 0x30FB stream). */
export function unHuff(block) {
  let i = 16, buffer = 0, count = 0;
  const bit = () => {
    if (count === 0) { buffer = i < block.length ? block[i] : 0; i++; count = 8; }
    return (buffer >> --count) & 1;
  };
  const bits = (n) => { let v = 0; while (n-- > 0) v = v * 2 + bit(); return v; };
  const number = () => {
    if (bit()) return bits(2);
    let n = 3;
    while (!bit()) {
      if (++n > 30) throw new Error('HUFF: bad number');
    }
    return bits(n) + 2 ** n - 4;
  };

  let type = bits(16);
  const wide = type & 0x8000 ? 32 : 24;
  if (type & 0x100) bits(wide);
  type &= ~0x100;
  if ((type & 0x00ff) !== 0xfb) throw new Error(`HUFF: unknown stream ${type.toString(16)}`);
  const size = bits(wide);
  if (size !== u32(block, 8)) throw new Error('HUFF: sizes differ');
  const clue = bits(8);

  // Canonical code: how many codes of each length, then which bytes they stand for.
  const perLength = [0];
  let total = 0, code = 0;
  for (let length = 1; ; length++) {
    code <<= 1;
    const n = number();
    perLength.push(n);
    total += n;
    code += n;
    if (total > 256 || length > 16) throw new Error('HUFF: bad code table');
    if (n && code === 2 ** length) break;
  }
  const used = new Uint8Array(256);
  const symbols = [];
  let next = 255;
  for (let k = 0; k < total; k++) {
    let leap = number() + 1;
    while (leap) {
      next = (next + 1) & 255;
      if (!used[next]) leap--;
    }
    used[next] = 1;
    symbols.push(next);
  }
  const symbol = () => {
    let value = 0, first = 0, index = 0;
    for (let length = 1; length < perLength.length; length++) {
      value = value * 2 + bit();
      const n = perLength[length];
      if (value - first < n) return symbols[index + value - first];
      index += n;
      first = (first + n) * 2;
    }
    throw new Error('HUFF: bad code');
  };

  const out = new Uint8Array(size);
  let o = 0;
  while (i <= block.length + 4) {
    const s = symbol();
    if (s !== clue) { out[o++] = s; continue; }
    const run = number();
    if (run) {
      out.fill(out[o - 1], o, o + run);
      o += run;
    } else if (bit()) break;
    else out[o++] = bits(8);
  }
  if (o !== size) throw new Error(`HUFF ends at ${o} of ${size}`);
  const kind = type & 0x7fff;
  const sums = kind === 0x32fb ? 1 : kind === 0x34fb ? 2 : 0;
  for (let pass = 0; pass < sums; pass++) for (let k = 1; k < size; k++) out[k] = (out[k] + out[k - 1]) & 255;
  return out;
}

export function unpack(raw) {
  const magic = ascii(raw.subarray(0, 4));
  if (magic === 'JDLZ') return unJdlz(raw);
  if (magic === 'HUFF') return unHuff(raw);
  return raw;
}

/** The blocks of a geometry or texture file by hash. */
export function pack(data, table) {
  const entries = new Map();
  for (const c of walk(data)) {
    if (c.id !== table) continue;
    for (let at = c.at; at < c.at + c.size; at += 24) {
      entries.set(u32(data, at), { at, offset: u32(data, at + 4), size: u32(data, at + 8), unpacked: u32(data, at + 12) });
    }
  }
  const block = (key) => {
    const e = entries.get(key);
    return e ? unpack(data.subarray(e.offset, e.offset + e.size)) : null;
  };
  return { data, entries, block };
}

export const geometry = (data) => pack(data, 0x134004);
export const textures = (data) => pack(data, 0x33310003);

/** The 156 byte description at the end of a texture block. */
export function describe(block) {
  const info = block.subarray(block.length - 156);
  return {
    name: text(info.subarray(12, 36)),
    key: u32(info, 36),
    pixelAt: u32(info, 48),
    paletteAt: u32(info, 52),
    pixels: u32(info, 56),
    palette: u32(info, 60),
    width: view(info).getUint16(68, true),
    height: view(info).getUint16(70, true),
    format: ascii(info.subarray(144, 148)),
    formatNumber: u32(info, 144),
  };
}

function colour565(c) {
  return [(c >> 11) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31];
}

function unDxt(data, width, height, kind) {
  const out = new Uint8ClampedArray(width * height * 4);
  const step = kind === 'DXT1' ? 8 : 16;
  const d = view(data);
  let at = 0;
  for (let by = 0; by < height; by += 4) {
    for (let bx = 0; bx < width; bx += 4, at += step) {
      const c = at + step - 8;
      const a = d.getUint16(c, true), b = d.getUint16(c + 2, true);
      const lo = colour565(a), hi = colour565(b);
      const four = a > b || kind !== 'DXT1';
      const palette = [lo, hi,
        lo.map((v, i) => (four ? (2 * v + hi[i]) / 3 : (v + hi[i]) / 2)),
        four ? lo.map((v, i) => (v + 2 * hi[i]) / 3) : [0, 0, 0]];
      const picks = d.getUint32(c + 4, true);
      let alphas = null;
      if (kind === 'DXT3') alphas = (k) => ((data[at + (k >> 1)] >> ((k & 1) * 4)) & 15) * 17;
      if (kind === 'DXT5') {
        const x = data[at], y = data[at + 1];
        const steps = [x, y];
        for (let i = 1; i < (x > y ? 7 : 5); i++) steps.push(((x > y ? 7 - i : 5 - i) * x + i * y) / (x > y ? 7 : 5));
        if (x <= y) steps.push(0, 255);
        let word = 0n;
        for (let i = 7; i >= 2; i--) word = (word << 8n) | BigInt(data[at + i]);
        alphas = (k) => steps[Number((word >> BigInt(3 * k)) & 7n)];
      }
      for (let k = 0; k < 16; k++) {
        const x = bx + (k & 3), y = by + (k >> 2);
        if (x >= width || y >= height) continue;
        const pick = (picks >>> (2 * k)) & 3;
        const o = (y * width + x) * 4;
        out.set(palette[pick], o);
        out[o + 3] = alphas ? alphas(k) : !four && pick === 3 ? 0 : 255;
      }
    }
  }
  return out;
}

/** {name, width, height, rgba} of a texture block, or null for an unknown format. */
export function image(block) {
  const info = describe(block);
  const { width, height } = info;
  const count = width * height;
  let rgba = null;
  if (info.format.startsWith('DXT')) rgba = unDxt(block.subarray(0, info.pixels), width, height, info.format);
  else if (info.formatNumber === 21) {
    rgba = new Uint8ClampedArray(count * 4);
    for (let o = 0; o < count * 4; o += 4) rgba.set([block[o + 2], block[o + 1], block[o], block[o + 3]], o);
  } else if (info.formatNumber === 41) {
    const pixelsFirst = info.paletteAt > info.pixelAt;
    const indexAt = pixelsFirst ? 0 : info.palette;
    const paletteAt = pixelsFirst ? info.pixels : 0;
    rgba = new Uint8ClampedArray(count * 4);
    for (let i = 0; i < count; i++) {
      const p = paletteAt + block[indexAt + i] * 4;
      rgba.set([block[p + 2], block[p + 1], block[p], block[p + 3]], i * 4);
    }
  }
  return rgba && { ...info, rgba };
}

/** A model part: name, vertices (9 floats each), indices and groups [texture, shader, start, count]. */
export function part(block) {
  const found = walk(block);
  const chunks = (id) => found.filter((c) => c.id === id);
  const head = chunks(0x134011)[0];
  const name = text(block.subarray(head.at + 164, head.at + head.size));
  const keys = (id) => chunks(id).flatMap((c) => Array.from({ length: c.size / 8 }, (_, i) => u32(block, c.at + i * 8)));
  const tex = keys(0x134012), shaders = keys(0x134013);
  const count = u32(block, chunks(0x134900)[0].at + 13 * 4);
  let { at, size } = chunks(0x134b02)[0];
  while (u32(block, at) === 0x11111111) { at += 4; size -= 4; }
  const groups = [];
  for (let k = 0; k < Math.floor(size / 60); k++) {
    const g = at + 60 * k;
    groups.push({ texture: tex[u32(block, g + 28)], shader: shaders[u32(block, g + 32)], start: u32(block, g + 52), count: u32(block, g + 12) });
  }
  let { at: iat, size: isize } = chunks(0x134b03)[0];
  while (isize >= 2 && view(block).getUint16(iat, true) === 0x1111) { iat += 2; isize -= 2; }
  const vc = chunks(0x134b01)[0];
  const vertices = new Float32Array(block.slice(vc.at + vc.size - count * 36, vc.at + vc.size).buffer);
  const indices = new Uint16Array(block.slice(iat, iat + (isize & ~1)).buffer);
  return { name, count, vertices, indices, groups };
}

/** Mount points of a model block: {name hash, matrix (4x4, row vectors: x', y', z', place)}. */
export function markers(block) {
  const out = new Map();
  const d = view(block);
  for (const c of walk(block)) {
    if (c.id !== 0x13401a) continue;
    let { at, size } = c;
    while (size >= 4 && u32(block, at) === 0x11111111) { at += 4; size -= 4; }
    for (let o = at; o + 80 <= at + size; o += 80) {
      const matrix = Array.from({ length: 16 }, (_, i) => d.getFloat32(o + 16 + i * 4, true));
      const key = u32(block, o);
      if (!out.has(key)) out.set(key, matrix);
    }
  }
  return out;
}
