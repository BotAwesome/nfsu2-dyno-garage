import assert from 'node:assert/strict';
import { test } from 'node:test';
import { platformModels } from '../src/planner/game/garage.js';
import { environmentMap, harmonics, translate } from '../src/planner/game/gameShader.js';

const register = (type, n) => ((type & 7) << 28) | ((type & 0x18) << 8) | n;
const dst = (type, n, mask = 15, shift = 0) => (0x80000000 | register(type, n) | (mask << 16) | (shift << 24)) >>> 0;
const src = (type, n, swizzle = 0xe4, modifier = 0) => (0x80000000 | register(type, n) | (swizzle << 16) | (modifier << 24)) >>> 0;
const code = (...tokens) => new Uint8Array(new Uint32Array(tokens).buffer);

test('shader instructions become GLSL', () => {
  const vertex = translate(code(0xfffe0101,
    0x0000001f, 0x80000000, dst(1, 0), // dcl position
    0x0002fffe, 1, 2, // a comment
    9, dst(4, 0, 1), src(1, 0), src(2, 10), // dp4 oPos.x, v0, c10
    4, dst(0, 2, 7), src(1, 0, 0x00), src(2, 3), src(0, 1, 0xe4, 1), // mad r2.xyz, v0.x, c3, -r1
    0x0000ffff), 0, 'c');
  assert.match(vertex, /oPos\.x = \(vec4\(dot\(v0, c\[10\]\)\)\)\.x;/);
  assert.match(vertex, /r2\.xyz = \(v0\.xxxx \* c\[3\] \+ \(-r1\)\)\.xyz;/);
  const pixel = translate(code(0xffff0101, 66, dst(3, 0), 66, dst(3, 1), 5, dst(0, 0, 15, 1), src(3, 0), src(3, 1), 0x0000ffff), 0, 'k');
  assert.match(pixel, /t0 = environment\(vT0\.xyz\);/);
  assert.match(pixel, /t1 = surface\(vT1\.xy\);/);
  assert.match(pixel, /r0 = \(t0 \* t1\) \* 2\.000;/);
  assert.throws(() => translate(code(0xfffe0101, 18, dst(0, 0), src(0, 1), 0x0000ffff), 0, 'c'), /instruction 18/);
});

test('a cube of surroundings is read face by face, in the order of WebGL', () => {
  const names = ['XNEG', 'XPOS', 'YNEG', 'YPOS', 'ZNEG', 'ZPOS'];
  const chunk = (id, body) => { const out = Buffer.alloc(8 + body.length); out.writeUInt32LE(id, 0); out.writeUInt32LE(body.length, 4); body.copy(out, 8); return out; };
  const info = Buffer.alloc(6 * 124), pixels = Buffer.alloc(4 + 6 * 4, 0x11);
  names.forEach((name, i) => {
    info.write(name, i * 124 + 12);
    info.writeUInt32LE(i * 4, i * 124 + 48);
    info.writeUInt16LE(1, i * 124 + 68);
    info.writeUInt16LE(1, i * 124 + 70);
    pixels.set([i, 100 + i, 200 + i, 255], 4 + i * 4); // blue, green, red
  });
  const file = Buffer.concat([chunk(0x33310001, Buffer.from('FRONTEND EnvironmentMaps ')), chunk(0x33310004, info), chunk(0x33320002, pixels)]);
  const cube = environmentMap(new Uint8Array(file));
  assert.equal(cube.size, 1);
  assert.deepEqual([...cube.faces[0]], [201, 101, 1, 255]);
  assert.deepEqual([...cube.faces[1]], [200, 100, 0, 255]);
  assert.equal(environmentMap(new Uint8Array(chunk(0x33310001, Buffer.from('nothing here')))), null);
});

test('a garage model is read point by point with its colour', () => {
  const chunk = (id, body) => { const out = Buffer.alloc(8 + body.length); out.writeUInt32LE(id, 0); out.writeUInt32LE(body.length, 4); body.copy(out, 8); return out; };
  const head = Buffer.alloc(176);
  head.write('FLOOR', 164);
  const record = Buffer.alloc(60);
  record.writeUInt32LE(3, 12);
  const points = Buffer.alloc(3 * 24);
  for (let i = 0; i < 3; i++) {
    points.writeFloatLE(i, i * 24);
    points.set([51, 102, 153, 255], i * 24 + 12); // blue, green, red, alpha
  }
  const corners = Buffer.from(new Uint16Array([2, 0, 1]).buffer);
  const file = chunk(0x80134010, Buffer.concat([chunk(0x134011, head), chunk(0x134012, Buffer.alloc(8)), chunk(0x134b02, record), chunk(0x134b01, points), chunk(0x134b03, corners)]));
  const [group] = platformModels(new Uint8Array(file));
  assert.equal(group.part, 'FLOOR');
  assert.deepEqual([group.position[0], group.position[3], group.position[6]], [2, 0, 1]);
  assert.ok(Math.abs(group.colour[0] - 0.6) < 1e-6 && Math.abs(group.colour[2] - 0.2) < 1e-6);
});

test('lights become coefficients that are bright towards them and dark away', () => {
  const c = harmonics({ ambient: [0, 0, 0], lights: [{ from: [0, 0, 2], colour: [1, 1, 1], glint: 1 }] });
  const at = ([x, y, z], channel) => [1, x * x, y * y, z * z, x * y, x * z, y * z, x, y, z].reduce((sum, term, i) => sum + term * c[i][channel], 0);
  assert.ok(at([0, 0, 1], 0) > 0.9 && Math.abs(at([0, 0, -1], 0)) < 0.1);
  assert.ok(Math.abs(at([0, 0, 1], 3) - 1) < 1e-9 && Math.abs(at([0, 0, -1], 3)) < 1e-9);
});
