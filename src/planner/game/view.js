// Draws groups of triangles with WebGL 2. Colours come in at drawing time from a "look", so painting
// a car does not touch its geometry. Car space: x forward, y left, z up.

import { harmonics } from './gameShader.js';

const VERTEX = `#version 300 es
in vec3 position; in vec3 normal; in vec2 uv;
uniform mat4 matrix;
out vec3 vPoint; out vec3 vNormal; out vec2 vUv;
void main() { vPoint = position; vNormal = normal; vUv = uv; gl_Position = matrix * vec4(position, 1.0); }`;

const ROOM = `/* Our own picture of a night garage, as the paint mirrors it: a lit platform below, dark walls with
   a warm doorway, a few lamps under the ceiling. */
vec3 room(vec3 r) {
  float turn = atan(r.y, r.x);
  vec3 wall = mix(vec3(0.10, 0.065, 0.03), vec3(0.015, 0.014, 0.012), smoothstep(0.0, 0.6, r.z));
  wall += vec3(0.35, 0.13, 0.05) * exp(-pow((turn - 2.6) / 0.35, 2.0)) * exp(-pow((r.z - 0.18) / 0.16, 2.0));
  float lamps = pow(max(cos(turn * 4.0 + 0.6), 0.0), 18.0) * exp(-pow((r.z - 0.62) / 0.07, 2.0));
  wall += vec3(1.0, 0.92, 0.72) * lamps * 1.6;
  wall += vec3(0.85, 0.8, 0.66) * exp(-pow((r.z - 0.97) / 0.07, 2.0));
  vec3 below = mix(vec3(1.0, 0.74, 0.22), vec3(0.22, 0.11, 0.02), smoothstep(0.35, 0.95, -r.z));
  return mix(wall, below, smoothstep(0.02, -0.22, r.z));
}
`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vPoint; in vec3 vNormal; in vec2 vUv;
uniform vec3 eye; uniform vec3 colour; uniform float mirror; uniform float metal; uniform float alpha;
uniform bool textured; uniform bool cut; uniform bool carbon; uniform bool glass; uniform int floorKind;
uniform sampler2D picture;
uniform bool garage; uniform float emit;
out vec4 result;
${ROOM}float noise(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
void main() {
  if (floorKind == 3) {
    /* The turntable: white hot in the middle, amber outside, a black edge. */
    float d = length(vUv);
    if (d > 1.0) discard;
    vec3 top = mix(vec3(0.7, 0.63, 0.43), vec3(0.6, 0.5, 0.3), smoothstep(0.3, 0.7, d));
    top = mix(top, vec3(0.3, 0.22, 0.1), smoothstep(0.7, 0.88, d));
    top = mix(top, vec3(0.03, 0.025, 0.018), smoothstep(0.885, 0.9, d));
    float a = 1.0 - smoothstep(0.985, 1.0, d);
    result = vec4(top * a, a);
    return;
  }
  if (floorKind > 0) {
    float d = length(vUv);
    float a = floorKind == 1 ? 0.75 * (1.0 - smoothstep(0.45, 1.0, d)) : 0.85 * exp(-pow((d - 0.62) / 0.24, 2.0)) * (1.0 - smoothstep(0.9, 1.0, d));
    result = vec4(colour * a, a);
    return;
  }
  vec3 view = normalize(eye - vPoint);
  vec3 n = normalize(vNormal);
  if (dot(n, view) < 0.0) n = -n;
  vec4 texel = textured ? texture(picture, vUv) : vec4(1.0);
  if (cut && texel.a < 0.5) discard;
  vec3 base = colour * texel.rgb;
  if (carbon) {
    vec2 cell = vec2(vPoint.x + vPoint.y, vPoint.z + vPoint.x - vPoint.y) * 34.0;
    float weave = mod(floor(cell.x) + floor(cell.y), 2.0);
    float strand = fract(mix(cell.x, cell.y, weave));
    base = vec3(0.035 + 0.05 * weave + 0.06 * sin(strand * 3.14159));
  }
  if (garage) {
    vec3 r = reflect(-view, n);
    float facing = max(dot(n, view), 0.0);
    vec3 sun = normalize(vec3(0.55, -0.25, 0.8));
    vec3 side = normalize(vec3(-0.35, 0.75, 0.3));
    /* Metal takes its light from what it mirrors, so by itself it is darker than paint. */
    vec3 body = base * (1.0 - 0.45 * metal);
    vec3 lit = vec3(0.34) + vec3(0.88, 0.8, 0.64) * max(dot(n, sun), 0.0) + vec3(0.34, 0.26, 0.16) * max(dot(n, side), 0.0)
      + vec3(0.95, 0.62, 0.16) * max(-n.z + 0.25, 0.0) * smoothstep(1.3, 0.05, vPoint.z);
    vec3 c = body * lit;
    c += metal * base * (pow(max(dot(n, normalize(view + sun)), 0.0), 14.0) * 0.7 + (noise(floor(vPoint * 420.0)) - 0.5) * 0.1);
    c += vec3(1.0, 0.86, 0.55) * pow(max(dot(n, normalize(view + sun)), 0.0), 38.0) * mirror * 2.4
      + vec3(1.0, 0.72, 0.16) * pow(max(dot(n, normalize(view + sun)), 0.0), 7.0) * mirror * 1.1 * (1.0 - metal);
    float coat = 0.07 + 0.93 * pow(1.0 - facing, 4.0);
    vec3 seen = room(r) * clamp(mirror * 3.2, 0.0, 1.0);
    if (glass) {
      float a = textured ? clamp(texel.a, 0.12, 0.9) : 0.35;
      vec3 glow = emit * (texel.rgb * 2.6 + vec3(0.22, 0.24, 0.3));
      result = vec4(c * a + seen * (coat + 0.12) + glow, min(a + emit * 0.6, 1.0));
      return;
    }
    c += seen * mix(vec3(coat), base * 1.4 + coat, metal * 0.7);
    c = mix(c, texel.rgb * 4.2 + vec3(0.6, 0.63, 0.74), emit);
    /* Highlights roll off instead of burning out. */
    c = mix(c, 1.0 - exp(-c * 1.35), step(0.75, max(c.r, max(c.g, c.b))));
    result = vec4(c * alpha, alpha);
    return;
  }
  vec3 key = normalize(vec3(0.45, -0.55, 0.75));
  vec3 fill = normalize(vec3(-0.4, 0.6, 0.35));
  float light = 0.42 + 0.14 * n.z + 0.55 * max(dot(n, key), 0.0) + 0.32 * max(dot(n, fill), 0.0);
  vec3 c = base * light;
  c += metal * base * (pow(max(dot(n, normalize(view + key)), 0.0), 9.0) * 0.8 + (noise(floor(vPoint * 420.0)) - 0.5) * 0.14);
  c += pow(max(dot(n, normalize(view + key)), 0.0), 60.0) * mirror;
  float z = reflect(-view, n).z;
  float studio = z < 0.0 ? 0.04 : 0.2 + 0.7 * exp(-pow((z - 0.28) / 0.16, 2.0)) + 0.35 * exp(-pow((z - 0.85) / 0.2, 2.0));
  float fresnel = mirror * (0.3 + 0.9 * pow(1.0 - max(dot(n, view), 0.0), 3.0));
  if (glass) {
    // A lamp cover lets the lamp behind it through; its highlights stay.
    float a = textured ? clamp(texel.a, 0.12, 0.9) : 0.35;
    result = vec4(c * a + studio * fresnel * 0.6, a);
    return;
  }
  result = vec4((c * (1.0 - fresnel * 0.5) + studio * fresnel) * alpha, alpha);
}`;

/* What the game's shader asks its host for: the picture around the car and the surface itself. */
const GAME_HOST = `uniform vec3 colour; uniform bool textured; uniform bool cut; uniform bool carbon; uniform bool glass; uniform bool garage; uniform bool window; uniform bool mapped;
uniform sampler2D picture; uniform samplerCube around; uniform float sheen; uniform bool skinned;
${ROOM}
vec4 environment(vec3 r) {
  /* The game's own garage, looked up the way the camera sees it. */
  if (mapped) return vec4(texture(around, r).rgb, 1.0);
  r = normalize(r);
  vec3 studio = vec3(r.z < 0.0 ? 0.04 : 0.2 + 0.7 * exp(-pow((r.z - 0.28) / 0.16, 2.0)) + 0.35 * exp(-pow((r.z - 0.85) / 0.2, 2.0)));
  /* The game's own surroundings are dim: the shader multiplies them up. */
  if (!garage) return vec4(clamp(studio * 0.2, 0.0, 1.0), 1.0);
  /* Windows show the pale walls at a flat angle and the dark ceiling from above; paint shows the
     lamps over it. */
  if (window) return vec4(mix(vec3(0.46, 0.36, 0.31), vec3(0.46, 0.34, 0.18), smoothstep(0.4, 0.8, r.z)) * smoothstep(-0.25, 0.02, r.z), 1.0);
  vec3 above = vec3(0.2, 0.17, 0.12) * smoothstep(0.12, 0.7, r.z);
  return vec4(clamp(room(r) * 0.06 + above, 0.0, 1.0), 1.0);
}
vec4 surface(vec2 uv) {
  vec4 texel = textured ? texture(picture, uv) : vec4(1.0);
  if (cut && texel.a < 0.5) discard;
  vec3 base = colour * texel.rgb;
  if (carbon) {
    vec2 cell = vec2(vPoint.x + vPoint.y, vPoint.z + vPoint.x - vPoint.y) * 34.0;
    float weave = mod(floor(cell.x) + floor(cell.y), 2.0);
    base = vec3(0.035 + 0.05 * weave + 0.06 * sin(fract(mix(cell.x, cell.y, weave)) * 3.14159));
  }
  /* The alpha of a surface is how glossy it is; a see-through cover keeps its own. */
  return vec4(base, glass && textured ? clamp(texel.a, 0.12, 1.0) : skinned ? texel.a : sheen);
}
vec4 finish(vec4 c) { return glass || window ? vec4(c.rgb * c.a, c.a) : vec4(c.rgb, 1.0); }`;

const LIGHTS = {
  garage: harmonics({ ambient: [0.13, 0.08, 0.085], lights: [
    { from: [0.12, -0.1, 1], colour: [0.78, 0.55, 0.4], glint: 0.8 },
    { from: [0.8, -0.45, 0.2], colour: [0.17, 0.1, 0.08], glint: 0.3 },
    { from: [-0.5, 0.75, 0.25], colour: [0.12, 0.08, 0.06], glint: 0.2 },
  ] }),
  studio: harmonics({ ambient: [0.36, 0.36, 0.37], lights: [
    { from: [0.45, -0.55, 0.75], colour: [0.6, 0.6, 0.6], glint: 0.8 },
    { from: [-0.4, 0.6, 0.35], colour: [0.34, 0.34, 0.36], glint: 0.3 },
  ] }),
};

/* The player's garage: pictures times the light stored in every point (half of full is 1). */
const ROOM_VERTEX = `#version 300 es
in vec3 position; in vec2 uv; in vec4 tint;
uniform mat4 matrix; uniform vec2 turn; uniform float lift;
out vec2 vUv; out vec4 vTint;
void main() {
  vUv = uv; vTint = tint;
  vec3 p = vec3(position.x * turn.x - position.y * turn.y, position.x * turn.y + position.y * turn.x, position.z + lift);
  gl_Position = matrix * vec4(p, 1.0);
}`;
const ROOM_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv; in vec4 vTint;
uniform sampler2D picture; uniform bool through;
out vec4 result;
void main() {
  vec4 texel = texture(picture, vUv);
  float a = through ? clamp(texel.a * vTint.a * 2.0, 0.0, 1.0) : 1.0;
  result = vec4(min(texel.rgb * vTint.rgb * 2.0, 1.0) * a, a);
}`;
const PLATFORM_TOP = 0.2; // how high the turntable's top lies above the garage floor

const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The box around some groups: {low, high}. */
export function bounds(groups) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const g of groups) {
    for (let i = 0; i < g.position.length; i++) {
      const a = i % 3;
      if (g.position[i] < low[a]) low[a] = g.position[i];
      if (g.position[i] > high[a]) high[a] = g.position[i];
    }
  }
  return { low, high };
}

/** The group whose triangles a ray from `from` meets first, or null. */
export function nearest(groups, from, to) {
  let found = null, best = Infinity;
  const [dx, dy, dz] = to;
  for (const g of groups) {
    const p = g.position;
    for (let i = 0; i + 8 < p.length; i += 9) {
      const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2];
      const bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
      const cx = dy * bz - dz * by, cy = dz * bx - dx * bz, cz = dx * by - dy * bx;
      const det = ax * cx + ay * cy + az * cz;
      if (Math.abs(det) < 1e-12) continue;
      const sx = from[0] - p[i], sy = from[1] - p[i + 1], sz = from[2] - p[i + 2];
      const u = (sx * cx + sy * cy + sz * cz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax;
      const v = (dx * qx + dy * qy + dz * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const far = (bx * qx + by * qy + bz * qz) / det;
      if (far > 0 && far < best) { best = far; found = g; }
    }
  }
  return found;
}

export function createView(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: true });
  if (!gl) throw new Error('WebGL 2');
  const ATTRIBUTES = ['position', 'normal', 'uv'];
  function link(vertex, fragment, names = ATTRIBUTES) {
    const made = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(made, shader);
    }
    // The same places in every program, so one upload of the geometry serves them all.
    names.forEach((name, i) => gl.bindAttribLocation(made, i, name));
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made));
    return made;
  }
  const program = link(VERTEX, FRAGMENT);
  gl.useProgram(program);
  const uniforms = Object.fromEntries(['matrix', 'eye', 'colour', 'mirror', 'metal', 'alpha', 'textured', 'cut', 'carbon', 'glass', 'floorKind', 'picture', 'garage', 'emit']
    .map((n) => [n, gl.getUniformLocation(program, n)]));

  function makeTexture(width, height, rgba) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.length));
    const power = (width & (width - 1)) === 0 && (height & (height - 1)) === 0;
    if (power) gl.generateMipmap(gl.TEXTURE_2D);
    else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, power ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    return texture;
  }

  function makeCube({ size, faces }) {
    const cube = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube);
    faces.forEach((rgba, i) => gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba));
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, side, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    return cube;
  }

  let room = null; // {source, program, parts, lift}
  /** Takes garage.js's models, or null for none. The car's box says how high they stand. */
  function setRoom(models, box) {
    if (room?.source !== models) {
      if (room) {
        room.parts.forEach((p) => { free(p); gl.deleteTexture(p.map); });
        gl.deleteProgram(room.program);
        room = null;
      }
      if (!models) return;
      const names = ['position', 'uv', 'tint'];
      const made = link(ROOM_VERTEX, ROOM_FRAGMENT, names);
      const maps = new Map();
      // The shadow tiles carry no opacity of their own and stay out.
      // The file also holds platforms for other places of its own; the car stands on the first one.
      const parts = models.filter((m) => m.texture && !m.texture.name.startsWith('SHD_') && (m.part.startsWith('BACKDROP') || m.part === 'DISC01')).map((m) => {
        if (!maps.has(m.texture)) maps.set(m.texture, makeTexture(m.texture.width, m.texture.height, m.texture.rgba));
        const array = gl.createVertexArray();
        gl.bindVertexArray(array);
        const buffers = [[m.position, 3], [m.uv, 2], [m.colour, 4]].map(([data, size], i) => {
          const buffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0);
          return buffer;
        });
        return { array, buffers, map: maps.get(m.texture), count: m.position.length / 3, through: /GLASS|GLOW/.test(m.texture.name) };
      });
      const at = (name) => gl.getUniformLocation(made, name);
      room = { source: models, program: made, parts, lift: 0, matrix: at('matrix'), turn: at('turn'), up: at('lift'), through: at('through'), picture: at('picture') };
    }
    if (room && box) room.lift = box.low[2] - PLATFORM_TOP - 0.004;
  }

  /** The garage turns with the camera, as the car turns on its platform in the game. */
  function drawRoom(matrix) {
    gl.useProgram(room.program);
    gl.uniformMatrix4fv(room.matrix, false, matrix);
    gl.uniform2f(room.turn, Math.cos(camera.azimuth + Math.PI / 2), Math.sin(camera.azimuth + Math.PI / 2));
    gl.uniform1f(room.up, room.lift);
    gl.uniform1i(room.picture, 0);
    for (const p of [...room.parts].sort((a, b) => a.through - b.through)) {
      gl.depthMask(!p.through);
      gl.uniform1i(room.through, p.through ? 1 : 0);
      gl.bindVertexArray(p.array);
      gl.bindTexture(gl.TEXTURE_2D, p.map);
      gl.drawArrays(gl.TRIANGLES, 0, p.count);
    }
    gl.depthMask(true);
  }

  function upload(g) {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    const buffers = [['position', g.position, 3], ['normal', g.normal, 3], ['uv', g.uv, 2]].map(([name, data, size]) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const location = ATTRIBUTES.indexOf(name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      return buffer;
    });
    return { ...g, array, buffers, count: g.position.length / 3 };
  }
  const free = (g) => { gl.deleteVertexArray(g.array); g.buffers.forEach((b) => gl.deleteBuffer(b)); };

  let skin = null;
  const textures = new Map();
  let drawn = [];
  let floor = [];
  const scene = { garage: false };
  const camera = { azimuth: 0.8, elevation: 0.2, distance: 9.5, centre: [0.1, 0, 0.35] };

  /** A flat square under the car; its uv run from -1 to 1. */
  function plane(kind, centre, rx, ry, colour) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    return upload({
      position: new Float32Array(corners.flatMap(([x, y]) => [centre[0] + x * rx, centre[1] + y * ry, centre[2]])),
      normal: new Float32Array(corners.flatMap(() => [0, 0, 1])),
      uv: new Float32Array(corners.flat()),
      floorKind: kind, colour,
    });
  }

  function setGroups(groups) {
    drawn.forEach(free);
    drawn = groups.map((g) => {
      if (g.texture && !textures.has(g.texture)) textures.set(g.texture, makeTexture(g.texture.width, g.texture.height, g.texture.rgba));
      return upload(g);
    });
  }

  /** The soft shadow and, with a neon colour, its glow. `box` is bounds() of the car; null removes both. */
  function setFloor(box, neon) {
    floor.forEach(free);
    floor = [];
    if (!box) return;
    const centre = [(box.low[0] + box.high[0]) / 2, 0, box.low[2] + 0.002];
    const rx = (box.high[0] - box.low[0]) / 2, ry = (box.high[1] - box.low[1]) / 2;
    if (scene.garage && !room) {
      const wide = Math.max(rx, ry) * 1.65;
      floor.push(plane(3, [centre[0], 0, centre[2] - 0.004], wide, wide, [0, 0, 0]));
    }
    floor.push(plane(1, centre, rx * 1.18, ry * 1.25, [0, 0, 0]));
    const spread = scene.garage ? [1.1, 1.24] : [1.5, 1.9];
    const glow = scene.garage ? neon?.map((v, i) => v * [1, 0.78, 0.4][i]) : neon;
    if (neon) floor.push(plane(2, [centre[0], 0, centre[2] + 0.002], rx * spread[0], ry * spread[1], glow));
  }

  /** The picture on the paint: {width, height, rgba}. */
  function setSkin(image) {
    if (skin) gl.deleteTexture(skin);
    skin = image ? makeTexture(image.width, image.height, image.rgba) : null;
  }

  function frame(aspect) {
    const { azimuth: a, elevation: e, centre } = camera;
    // Inside the garage the camera stays in front of its walls and under its ceiling.
    const distance = room ? Math.min(camera.distance, 10.2, e > 0 ? (4.7 - centre[2]) / Math.sin(e) : 10.2) : camera.distance;
    const back = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
    const forward = back.map((v) => -v);
    const right = unit(cross(forward, [0, 0, 1]));
    const up = cross(right, forward);
    const eye = centre.map((v, i) => v + back[i] * distance);
    // Narrow pictures get a wider angle, so the whole car stays in view.
    const tan = Math.tan(0.19) * Math.max(1, 1.7 / aspect);
    return { eye, forward, right, up, aspect, tan };
  }

  let game = null; // the game's car shader as a program of ours
  /** Takes gameShader.js's shader, or null for our own; throws if the browser cannot build it. */
  function setGame(shader) {
    if (game?.shader === shader) return;
    if (game) {
      gl.deleteProgram(game.program);
      gl.deleteTexture(game.cube);
    }
    game = null;
    if (!shader) return;
    const made = link(shader.vertex, shader.fragment(GAME_HOST));
    const at = (name) => gl.getUniformLocation(made, name);
    game = { shader, program: made, c: at('c'), k: at('k'), colour: at('colour'), textured: at('textured'), cut: at('cut'), carbon: at('carbon'), glass: at('glass'), garage: at('garage'), window: at('window'), mapped: at('mapped'), sheen: at('sheen'), skinned: at('skinned'), around: at('around'), cube: shader.around ? makeCube(shader.around) : null, picture: at('picture') };
  }

  /** The constants that stay for the whole picture. */
  function aim(rows, f) {
    const { eye } = f;
    const mapped = scene.garage && !!game.cube;
    const c = new Float32Array(96 * 4);
    const put = (name, values) => { const n = game.shader.at[name]; if (n !== undefined) values.forEach((v, i) => c.set(v, (n + i) * 4)); };
    put('HarmonicCoeff', LIGHTS[scene.garage ? 'garage' : 'studio']);
    put('WorldViewProj', rows);
    // The game's map turns with the camera; our own surroundings are asked for in car space.
    put('WorldView', mapped ? [[...f.right, 0], [...f.up.map((v) => -v), 0], [...f.forward, 0]] : [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]]);
    put('LocalEyePos', [[...eye, 1]]);
    gl.uniform1i(game.around, 1);
    gl.uniform1i(game.mapped, mapped ? 1 : 0);
    return { c, put, mapped };
  }

  function drawGame(g, l, texture, constants) {
    const m = l.material;
    const { c, put } = constants;
    const all = (v) => [v, v, v, v];
    // Judged by screenshots: our surroundings need less gloss than the game's own.
    // Our own surroundings need less gloss than the game's own map.
    const gloss = !scene.garage || constants.mapped ? 1 : g.role === 'glass' ? 1.25 : 0.45;
    // Judged by screenshots: on the body the game's map shows at less than its full strength.
    const mirrored = constants.mapped && g.role !== 'glass' ? 0.4 : gloss;
    put('DiffuseMin', [[...m.diffuseMin, g.glass || g.role === 'glass' ? Math.min(1, Math.max(0.2, m.alpha)) : 1]]);
    put('DiffuseRange', [[...m.diffuseRange, 0]]);
    put('SpecularMin', [[...m.specularMin.map((v) => v * gloss), 0]]);
    put('SpecularRange', [[...m.specularRange.map((v) => v * gloss), 0]]);
    put('SpecularPower', [all(Math.max(0.01, m.specularPower))]);
    put('EnvmapPower', [all(Math.max(0.01, m.envmapPower))]);
    const k = new Float32Array(8 * 4);
    k.set([...m.envmapMin.map((v) => v * mirrored), 0], game.shader.pixelAt.EnvmapMin * 4);
    k.set([...m.envmapRange.map((v) => v * mirrored), 0], game.shader.pixelAt.EnvmapRange * 4);
    gl.uniform4fv(game.c, c);
    gl.uniform4fv(game.k, k);
    // A tinted window takes its colour from its material.
    const shade = scene.garage && g.role === 'rim' ? 0.42 : 1;
    gl.uniform3fv(game.colour, ((g.role === 'glass' && l.painted) || (l.skin && skin) ? [255, 255, 255] : l.colour).map((v) => (v * shade) / 255));
    gl.uniform1i(game.window, g.role === 'glass' ? 1 : 0);
    gl.uniform1i(game.textured, texture ? 1 : 0);
    gl.uniform1i(game.cut, g.cut ? 1 : 0);
    gl.uniform1i(game.carbon, l.carbon ? 1 : 0);
    gl.uniform1i(game.glass, g.glass ? 1 : 0);
    gl.uniform1i(game.skinned, l.skin && skin ? 1 : 0);
    gl.uniform1f(game.sheen, g.glass || g.role === 'glass' ? 1 : l.gloss ?? 0.5);
  }

  /** `look(group)` answers {colour, mirror, metal, alpha, skin, carbon} for a group. */
  function render(look, size) {
    const ratio = Math.min(globalThis.devicePixelRatio ?? 1, 2);
    const width = size?.width ?? Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = size?.height ?? Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const f = frame(width / height);
    const near = 0.3, far = 90;
    const rows = [
      [...f.right.map((v) => v / (f.tan * f.aspect)), -dot(f.right, f.eye) / (f.tan * f.aspect)],
      [...f.up.map((v) => v / f.tan), -dot(f.up, f.eye) / f.tan],
      [...f.forward.map((v) => v * (far + near) / (far - near)), (-dot(f.forward, f.eye) * (far + near) - 2 * far * near) / (far - near)],
      [...f.forward, -dot(f.forward, f.eye)],
    ];
    if (room) drawRoom([0, 1, 2, 3].flatMap((column) => rows.map((r) => r[column])));
    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.matrix, false, [0, 1, 2, 3].flatMap((column) => rows.map((r) => r[column])));
    gl.uniform3fv(uniforms.eye, f.eye);
    gl.uniform1i(uniforms.picture, 0);
    gl.uniform1i(uniforms.garage, scene.garage ? 1 : 0);

    gl.depthMask(false);
    for (const g of floor) {
      gl.bindVertexArray(g.array);
      gl.uniform1i(uniforms.floorKind, g.floorKind);
      gl.uniform3fv(uniforms.colour, g.colour.map((v) => v / 255));
      gl.drawArrays(gl.TRIANGLES, 0, g.count);
    }
    gl.depthMask(true);
    gl.uniform1i(uniforms.floorKind, 0);

    // Decals on top of the finished paint, see-through covers last.
    let constants = null;
    if (game) {
      gl.useProgram(game.program);
      gl.uniform1i(game.picture, 0);
      gl.uniform1i(game.garage, scene.garage ? 1 : 0);
      if (game.cube) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, game.cube);
        gl.activeTexture(gl.TEXTURE0);
      }
      constants = aim(rows, f);
    }
    const order = (g) => (g.glass ? 2 : g.cut ? 1 : 0);
    for (const g of [...drawn].sort((x, y) => order(x) - order(y))) {
      const l = look(g);
      gl.depthMask(!g.glass);
      // Lit headlights stay with our program: the game's shader has no glow.
      const theirs = !!game && !!l.material && !(scene.garage && (g.role === 'lamp' || g.role === 'reflector'));
      if (game) gl.useProgram(theirs ? game.program : program);
      if (theirs) {
        const picture = l.skin ? skin : g.texture ? textures.get(g.texture) : null;
        gl.bindVertexArray(g.array);
        if (picture) gl.bindTexture(gl.TEXTURE_2D, picture);
        drawGame(g, l, picture, constants);
        gl.drawArrays(gl.TRIANGLES, 0, g.count);
        continue;
      }
      gl.uniform1i(uniforms.glass, g.glass ? 1 : 0);
      gl.uniform1f(uniforms.emit, scene.garage && g.role === 'lamp' ? 1 : 0);
      gl.bindVertexArray(g.array);
      const texture = l.skin ? skin : g.texture ? textures.get(g.texture) : null;
      if (texture) gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform3fv(uniforms.colour, (l.skin && skin ? [255, 255, 255] : l.colour).map((v) => (scene.garage && g.role === 'rim' ? v * 0.5 : v) / 255));
      gl.uniform1f(uniforms.mirror, scene.garage && g.role === 'glass' ? Math.max(l.mirror ?? 0, 0.55) : l.mirror ?? 0.04);
      gl.uniform1f(uniforms.metal, scene.garage && g.role === 'rim' ? 1 : l.metal ?? 0);
      gl.uniform1f(uniforms.alpha, l.alpha ?? 1);
      gl.uniform1i(uniforms.textured, texture ? 1 : 0);
      gl.uniform1i(uniforms.cut, g.cut ? 1 : 0);
      gl.uniform1i(uniforms.carbon, l.carbon ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, g.count);
    }
    gl.depthMask(true);
  }

  /** Points the camera at a box so that it fills the picture; angles stay as they are. */
  function fit(box, aspect, margin = 1.08) {
    camera.centre = [0, 1, 2].map((i) => (box.low[i] + box.high[i]) / 2);
    camera.distance = 1;
    const f = frame(aspect);
    let need = 0;
    for (let corner = 0; corner < 8; corner++) {
      const p = [0, 1, 2].map((i) => ((corner >> i) & 1 ? box.high[i] : box.low[i]) - camera.centre[i]);
      const depth = dot(p, f.forward);
      need = Math.max(need, Math.abs(dot(p, f.right)) / (f.tan * f.aspect) - depth, Math.abs(dot(p, f.up)) / f.tan - depth);
    }
    camera.distance = need * margin;
  }

  /** The nearest group under a point of the canvas, in CSS pixels from its corner, or null. */
  function pick(x, y) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const f = frame(width / height);
    const side = ((2 * x) / width - 1) * f.tan * f.aspect, rise = (1 - (2 * y) / height) * f.tan;
    return nearest(drawn, f.eye, f.forward.map((v, i) => v + f.right[i] * side + f.up[i] * rise));
  }

  const destroy = () => gl.getExtension('WEBGL_lose_context')?.loseContext();

  return { camera, scene, setGroups, setFloor, setSkin, render, fit, pick, setGame, setRoom, destroy };
}
