// The game's own car shader, read from the player's game folder when the car is opened. The program
// holds it as Direct3D 9 shader model 1.1 code; here that code is translated to GLSL in memory.
// Nothing of it is part of this app, and nothing is stored.

import * as nfs from './nfs.js';

const u16 = (b, at) => b[at] | (b[at + 1] << 8);
const ascii = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));
const text = (b, at) => ascii(b, at, b.indexOf(0, at) - at);

/** A named resource of a Windows program, or null. */
export function resource(exe, wanted) {
  const pe = nfs.u32(exe, 0x3c);
  const sections = u16(exe, pe + 6), optional = u16(exe, pe + 20);
  let table = null;
  for (let i = 0; i < sections; i++) {
    const at = pe + 24 + optional + i * 40;
    if (ascii(exe, at, 5) === '.rsrc') table = { va: nfs.u32(exe, at + 12), raw: nfs.u32(exe, at + 20) };
  }
  if (!table) return null;
  const nameOf = (id) => {
    if (id < 0x80000000) return String(id);
    const at = table.raw + (id & 0x7fffffff);
    return Array.from({ length: u16(exe, at) }, (_, i) => String.fromCharCode(u16(exe, at + 2 + i * 2))).join('');
  };
  const look = (offset, named) => {
    const at = table.raw + offset;
    for (let i = 0; i < u16(exe, at + 12) + u16(exe, at + 14); i++) {
      const id = nfs.u32(exe, at + 16 + i * 8), to = nfs.u32(exe, at + 20 + i * 8);
      const match = named || nameOf(id) === wanted;
      if (to >= 0x80000000) {
        const found = look(to & 0x7fffffff, match);
        if (found) return found;
      } else if (match) {
        const entry = table.raw + to;
        const start = nfs.u32(exe, entry) - table.va + table.raw;
        return exe.slice(start, start + nfs.u32(exe, entry + 4));
      }
    }
    return null;
  };
  return look(0, false);
}

/** The names and registers of a constant table (the body after its `CTAB` tag). */
function constants(b) {
  const at = nfs.u32(b, 16);
  return new Map(Array.from({ length: nfs.u32(b, 12) }, (_, i) => {
    const p = at + i * 20;
    return [text(b, nfs.u32(b, p)), u16(b, p + 6)];
  }));
}

/** The shader of one kind (0xfffe0101 vertex, 0xffff0101 pixel) that names the wanted constant. */
function shader(effect, version, wanted) {
  for (let at = 0; at + 12 <= effect.length; at += 4) {
    if (nfs.u32(effect, at) !== version) continue;
    const comment = nfs.u32(effect, at + 4);
    if ((comment & 0xffff) !== 0xfffe || ascii(effect, at + 8, 4) !== 'CTAB') continue;
    const names = constants(effect.subarray(at + 12, at + 8 + ((comment >>> 16) & 0x7fff) * 4));
    if (names.has(wanted)) return { at, names };
  }
  throw new Error(`no shader with ${wanted}`);
}

const ARITHMETIC = {
  1: (a) => a,
  2: (a, b) => `${a} + ${b}`,
  3: (a, b) => `${a} - ${b}`,
  4: (a, b, c) => `${a} * ${b} + ${c}`,
  5: (a, b) => `${a} * ${b}`,
  7: (a) => `vec4(inversesqrt(max(abs(${a}.w), 1e-12)))`,
  8: (a, b) => `vec4(dot(${a}.xyz, ${b}.xyz))`,
  9: (a, b) => `vec4(dot(${a}, ${b}))`,
  10: (a, b) => `min(${a}, ${b})`,
  11: (a, b) => `max(${a}, ${b})`,
  14: (a) => `vec4(exp2(${a}.w))`,
  15: (a) => `vec4(log2(max(abs(${a}.w), 1e-12)))`,
};

/**
 * The instructions of one shader as GLSL statements. `bank` is the name of the uniform array the
 * constants are read from. A pixel shader's `tex t0` becomes `environment(...)`, `tex t1`
 * `surface(...)`: the host brings the pictures.
 */
export function translate(code, at, bank) {
  const pixel = nfs.u32(code, at) === 0xffff0101;
  const lines = [], own = new Map(), used = new Set();
  const register = (token) => {
    const type = ((token >>> 28) & 7) | ((token >>> 8) & 0x18);
    const n = token & 0x7ff;
    if (token & 0x2000) throw new Error('relative addressing');
    if (type === 2) return own.has(n) ? `d${n}` : `${bank}[${n}]`;
    const name = type === 4 && n === 0 ? 'oPos' : type === 3 && pixel ? `t${n}` : { 0: 'r', 1: 'v', 5: 'oD', 6: 'oT' }[type] + n;
    if (name.startsWith('undefined')) throw new Error(`register type ${type}`);
    if (type !== 1) used.add(name);
    return name;
  };
  const source = (token) => {
    const swizzle = [0, 1, 2, 3].map((i) => 'xyzw'[(token >>> (16 + i * 2)) & 3]).join('');
    const modifier = (token >>> 24) & 15;
    if (modifier > 1) throw new Error(`source modifier ${modifier}`);
    const value = register(token) + (swizzle === 'xyzw' ? '' : `.${swizzle}`);
    return modifier ? `(-${value})` : value;
  };
  const assign = (token, value) => {
    const mask = [...'xyzw'].filter((_, i) => token & (0x10000 << i)).join('');
    const shift = (token >>> 24) & 15;
    let result = value;
    if (shift) result = `(${result}) * ${(2 ** (shift < 8 ? shift : shift - 16)).toFixed(3)}`;
    if (token & 0x100000) result = `clamp(${result}, 0.0, 1.0)`;
    const name = register(token);
    lines.push(mask === 'xyzw' ? `${name} = ${result};` : `${name}.${mask} = (${result}).${mask};`);
  };

  let o = at + 4;
  for (;;) {
    if (o + 4 > code.length) throw new Error('shader without an end');
    const token = nfs.u32(code, o);
    if (token === 0x0000ffff) break;
    o += 4;
    if ((token & 0xffff) === 0xfffe) {
      o += ((token >>> 16) & 0x7fff) * 4;
      continue;
    }
    const op = token & 0xffff;
    if (op === 81) {
      const n = nfs.u32(code, o) & 0x7ff;
      const d = new DataView(code.buffer, code.byteOffset + o + 4, 16);
      own.set(n, [0, 4, 8, 12].map((i) => d.getFloat32(i, true).toFixed(6)));
      o += 20;
      continue;
    }
    // Every parameter token has its highest bit set; the next instruction does not.
    const params = [];
    // A declaration starts with a token that names what the register holds.
    if (op === 31) o += 4;
    while (o + 4 <= code.length && nfs.u32(code, o) >= 0x80000000) { params.push(nfs.u32(code, o)); o += 4; }
    if (op === 31 || op === 0) continue;
    if (op === 66) {
      const n = params[0] & 0x7ff;
      assign(params[0], n === 0 ? 'environment(vT0.xyz)' : 'surface(vT1.xy)');
      continue;
    }
    if (!ARITHMETIC[op]) throw new Error(`instruction ${op}`);
    assign(params[0], ARITHMETIC[op](...params.slice(1).map(source)));
  }
  const declared = [...own].map(([n, v]) => `const vec4 d${n} = vec4(${v.join(', ')});`);
  return [...declared, ...[...used].map((name) => `vec4 ${name} = vec4(0.0);`), ...lines].join('\n  ');
}

/** Vertex and pixel shader of the car effect as GLSL, and where their named constants go. */
export function carShader(exe) {
  const effect = resource(exe, 'IDI_CAR_FX');
  if (!effect) throw new Error('no car effect');
  const vertex = shader(effect, 0xfffe0101, 'HarmonicCoeff');
  const pixel = shader(effect, 0xffff0101, 'EnvmapMin');
  return {
    vertex: `#version 300 es
in vec3 position; in vec3 normal; in vec2 uv;
uniform vec4 c[96];
out vec3 vPoint; out vec4 vD0; out vec4 vD1; out vec4 vT0; out vec4 vT1;
void main() {
  vec4 v0 = vec4(position, 1.0), v1 = vec4(normal, 1.0), v2 = vec4(uv, 0.0, 1.0);
  ${translate(effect, vertex.at, 'c')}
  gl_Position = oPos; vPoint = position;
  vD0 = clamp(oD0, 0.0, 1.0); vD1 = clamp(oD1, 0.0, 1.0); vT0 = oT0; vT1 = oT1;
}`,
    /** `host` declares environment(vec3), surface(vec2) and finish(vec4). */
    fragment: (host) => `#version 300 es
precision highp float;
in vec3 vPoint; in vec4 vD0; in vec4 vD1; in vec4 vT0; in vec4 vT1;
uniform vec4 k[8];
out vec4 result;
${host}
void main() {
  vec4 v0 = vD0, v1 = vD1;
  ${translate(effect, pixel.at, 'k')}
  result = finish(clamp(r0, 0.0, 1.0));
}`,
    at: Object.fromEntries([...vertex.names]),
    pixelAt: Object.fromEntries([...pixel.names]),
  };
}

const MATERIAL = 0x135200;
const NAMES_MATERIAL = 0x6ba02c05; // the attribute of a part that names its light material
const GLOSS = nfs.nameHash('GLOSS'); // how strongly a paint or vinyl colour mirrors, out of 255

/** One light material record as the constants the car shader takes. */
export function lightMaterial(b, at) {
  const d = new DataView(b.buffer, b.byteOffset + at + 48, 112);
  const f = (i) => d.getFloat32(i * 4, true);
  const rgb = (i) => [1, 2, 3].map((k) => f(i) * f(i + k));
  const pair = (low, high) => {
    const min = rgb(low), max = rgb(high);
    return [min, max.map((v, i) => v - min[i])];
  };
  const [diffuseMin, diffuseRange] = pair(0, 4);
  const [specularMin, specularRange] = pair(11, 15);
  const [envmapMin, envmapRange] = pair(20, 24);
  return { diffuseMin, diffuseRange, alpha: f(8), specularPower: f(10), specularMin, specularRange, envmapPower: f(19), envmapMin, envmapRange };
}

/** The light materials of GLOBALB.BUN by name hash, and which of them each part names. */
export function lightMaterials(b) {
  const chunks = nfs.walk(b);
  const materials = new Map(chunks.filter((c) => c.id === MATERIAL && c.size >= 160).map((c) => [nfs.nameHash(text(b, c.at + 20)), lightMaterial(b, c.at)]));
  const first = (id) => chunks.find((c) => c.id === id);
  const table = first(0x34604), pairs = first(0x34605), lists = first(0x3460c);
  const ofPart = new Map(), glossOf = new Map();
  if (table && pairs && lists) {
    for (let at = table.at; at + 14 <= table.at + table.size; at += 14) {
      const list = u16(b, at + 10);
      if (list === 0xffff) continue;
      const base = lists.at + list * 2;
      for (let i = 0; i < u16(b, base); i++) {
        const pair = pairs.at + u16(b, base + 2 + i * 2) * 8;
        if (nfs.u32(b, pair) === NAMES_MATERIAL) ofPart.set(nfs.u32(b, at), nfs.u32(b, pair + 4));
        if (nfs.u32(b, pair) === GLOSS) glossOf.set(nfs.u32(b, at), Math.min(255, nfs.u32(b, pair + 4)));
      }
    }
  }
  return { materials, ofPart, glossOf };
}

const PAINT_ITEM = { skin: 'paint', spoiler: 'spoilerPaint', mirror: 'mirrorPaint', roof: 'roofPaint', rim: 'rimPaint', caliper: 'caliperPaint', exhaust: 'exhaustPaint', glass: 'tint' };
const FOLLOWS_BODY = new Set(['spoiler', 'mirror', 'roof']);

/**
 * The light material of a group of triangles: the one the chosen paint names, else the one that goes
 * by the name of the group's shader. {material, painted}; `painted` says it came with a choice.
 */
export function materialOf({ materials, ofPart, glossOf }, planner, keys, group) {
  const named = (name) => materials.get(nfs.nameHash(name));
  if (group.carbon) return { material: named('CARBONFIBER'), painted: false };
  const chosen = (role) => {
    const item = planner.item(PAINT_ITEM[role]);
    return item && materials.get(ofPart.get(keys[item.slots[0]]));
  };
  const paint = chosen(group.role) ?? (FOLLOWS_BODY.has(group.role) ? chosen('skin') : null);
  if (paint) {
    const key = (role) => keys[planner.item(PAINT_ITEM[role])?.slots[0]];
    return { material: paint, painted: true, gloss: (glossOf.get(key(group.role)) ?? glossOf.get(key('skin')) ?? 128) / 255 };
  }
  return { material: named(group.kind ?? '') ?? named(group.role === 'glass' ? 'WINDSHIELD' : 'DULLPLASTIC'), painted: false };
}

/**
 * Lights as the ten coefficients the shader takes, in the order 1, x², y², z², xy, xz, yz, x, y, z:
 * rgb lights a surface by its normal, the fourth value places the highlights by the reflection.
 */
export function harmonics({ ambient, lights }) {
  const out = Array.from({ length: 10 }, () => [0, 0, 0, 0]);
  const add = (channel, amount, [x, y, z], [one, linear, square]) => {
    const terms = [one, square * x * x, square * y * y, square * z * z, 2 * square * x * y, 2 * square * x * z, 2 * square * y * z, linear * x, linear * y, linear * z];
    terms.forEach((v, i) => { out[i][channel] += v * amount; });
  };
  ambient.forEach((v, i) => { out[0][i] += v; });
  for (const { from, colour, glint = 0 } of lights) {
    const l = Math.hypot(...from);
    const unit = from.map((v) => v / l);
    // A smooth stand-in for max(cos, 0), and a lobe that stays between 0 and 1.
    colour.forEach((v, i) => add(i, v, unit, [0.1458, 0.5, 0.3125]));
    if (glint) add(3, glint, unit, [-0.1, 0.5, 0.6]);
  }
  return out;
}

// In the order WebGL takes the faces of a cube; the axes are the camera's: x right, y up, z ahead.
const FACES = ['XPOS', 'XNEG', 'YPOS', 'YNEG', 'ZPOS', 'ZNEG'];

/**
 * The cube of surroundings a platform file brings for the paint to mirror: {size, faces} with six
 * rgba pictures in the order of WebGL, or null.
 */
export function environmentMap(b) {
  const chunks = nfs.walk(b);
  const from = chunks.findIndex((c) => c.id === 0x33310001 && ascii(b, c.at, c.size).includes('EnvironmentMaps'));
  if (from < 0) return null;
  const info = chunks.slice(from).find((c) => c.id === 0x33310004);
  const data = chunks.slice(from).find((c) => c.id === 0x33320002);
  if (!info || !data) return null;
  let start = data.at;
  while (nfs.u32(b, start) === 0x11111111) start += 4;
  const found = new Map();
  let size = 0;
  for (let at = info.at; at + 124 <= info.at + info.size; at += 124) {
    const name = ascii(b, at + 12, 24).split('\0')[0];
    const width = u16(b, at + 68), pixels = start + nfs.u32(b, at + 48);
    if (!FACES.includes(name) || width !== u16(b, at + 70) || pixels + width * width * 4 > data.at + data.size) continue;
    const rgba = new Uint8Array(width * width * 4);
    for (let o = 0; o < rgba.length; o += 4) rgba.set([b[pixels + o + 2], b[pixels + o + 1], b[pixels + o], 255], o);
    found.set(name, rgba);
    size = width;
  }
  return found.size === 6 ? { size, faces: FACES.map((name) => found.get(name)) } : null;
}

/** The shader and materials of a game folder; throws where the program or its data cannot be read. */
export async function openGameShader(source) {
  const [exe, global] = await Promise.all([source.read('speed2.exe'), source.read('GLOBAL/GLOBALB.BUN')]);
  // The player's own garage; without its file our surroundings stand in.
  const around = await source.read('FRONTEND/PLATFORMS/Crib01.BIN').then(environmentMap).catch(() => null);
  return { ...carShader(exe), ...lightMaterials(global), around };
}
