// Draws groups of triangles with WebGL 2. Colours come in at drawing time from a "look", so painting
// a car does not touch its geometry. Car space: x forward, y left, z up.

const VERTEX = `#version 300 es
in vec3 position; in vec3 normal; in vec2 uv;
uniform mat4 matrix;
out vec3 vPoint; out vec3 vNormal; out vec2 vUv;
void main() { vPoint = position; vNormal = normal; vUv = uv; gl_Position = matrix * vec4(position, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vPoint; in vec3 vNormal; in vec2 vUv;
uniform vec3 eye; uniform vec3 colour; uniform float mirror; uniform float metal; uniform float alpha;
uniform bool textured; uniform bool cut; uniform bool carbon; uniform bool glass; uniform int floorKind;
uniform sampler2D picture;
out vec4 result;
float noise(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
void main() {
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

export function createView(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: true });
  if (!gl) throw new Error('WebGL 2');
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  const uniforms = Object.fromEntries(['matrix', 'eye', 'colour', 'mirror', 'metal', 'alpha', 'textured', 'cut', 'carbon', 'glass', 'floorKind', 'picture']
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

  function upload(g) {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    const buffers = [['position', g.position, 3], ['normal', g.normal, 3], ['uv', g.uv, 2]].map(([name, data, size]) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const location = gl.getAttribLocation(program, name);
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
    floor.push(plane(1, centre, rx * 1.18, ry * 1.25, [0, 0, 0]));
    if (neon) floor.push(plane(2, [centre[0], 0, centre[2] + 0.002], rx * 1.5, ry * 1.9, neon));
  }

  /** The picture on the paint: {width, height, rgba}. */
  function setSkin(image) {
    if (skin) gl.deleteTexture(skin);
    skin = image ? makeTexture(image.width, image.height, image.rgba) : null;
  }

  function frame(aspect) {
    const { azimuth: a, elevation: e, distance, centre } = camera;
    const back = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
    const forward = back.map((v) => -v);
    const right = unit(cross(forward, [0, 0, 1]));
    const up = cross(right, forward);
    const eye = centre.map((v, i) => v + back[i] * distance);
    // Narrow pictures get a wider angle, so the whole car stays in view.
    const tan = Math.tan(0.19) * Math.max(1, 1.7 / aspect);
    return { eye, forward, right, up, aspect, tan };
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
    const near = 0.3, far = 60;
    const rows = [
      [...f.right.map((v) => v / (f.tan * f.aspect)), -dot(f.right, f.eye) / (f.tan * f.aspect)],
      [...f.up.map((v) => v / f.tan), -dot(f.up, f.eye) / f.tan],
      [...f.forward.map((v) => v * (far + near) / (far - near)), (-dot(f.forward, f.eye) * (far + near) - 2 * far * near) / (far - near)],
      [...f.forward, -dot(f.forward, f.eye)],
    ];
    gl.uniformMatrix4fv(uniforms.matrix, false, [0, 1, 2, 3].flatMap((column) => rows.map((r) => r[column])));
    gl.uniform3fv(uniforms.eye, f.eye);
    gl.uniform1i(uniforms.picture, 0);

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
    const order = (g) => (g.glass ? 2 : g.cut ? 1 : 0);
    for (const g of [...drawn].sort((x, y) => order(x) - order(y))) {
      const l = look(g);
      gl.depthMask(!g.glass);
      gl.uniform1i(uniforms.glass, g.glass ? 1 : 0);
      gl.bindVertexArray(g.array);
      const texture = l.skin ? skin : g.texture ? textures.get(g.texture) : null;
      if (texture) gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform3fv(uniforms.colour, (l.skin && skin ? [255, 255, 255] : l.colour).map((v) => v / 255));
      gl.uniform1f(uniforms.mirror, l.mirror ?? 0.04);
      gl.uniform1f(uniforms.metal, l.metal ?? 0);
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

  const destroy = () => gl.getExtension('WEBGL_lose_context')?.loseContext();

  return { camera, setGroups, setFloor, setSkin, render, fit, destroy };
}
