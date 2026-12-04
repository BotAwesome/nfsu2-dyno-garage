// Puts a planned car together from the models in the player's own game folder.
// Car space: x forward, y left, z up.

import { extend } from '../keys.js';
import { colourOf, composeSkin, lookOf } from '../look.js';
import { DECAL_PLACES } from '../model.js';
import { platformModels } from './garage.js';
import { openGameShader } from './gameShader.js';
import * as nfs from './nfs.js';

const MATERIALS = {
  CARSKIN: { colour: null, mirror: 0.3 },
  DULLPLASTIC: { colour: [26, 27, 29] },
  PLAINNOTHING: { colour: [10, 10, 11] },
  GRILL: { colour: [20, 20, 22] },
  RUBBER: { colour: [70, 70, 72], bare: [32, 33, 35], textured: true },
  PAINTED: { colour: null, mirror: 0.3 }, // paint of skirts and some bumpers and kits, under its own shader
  MAGSILVER: { colour: [255, 255, 255], bare: [186, 190, 197], mirror: 0.24, textured: true },
  MAGCHROME: { colour: [255, 255, 255], bare: [214, 220, 228], mirror: 0.55, textured: true },
  MAGGUNMETAL: { colour: [150, 156, 166], bare: [98, 103, 112], mirror: 0.3, textured: true },
  USER_RIMS: { colour: [255, 255, 255], bare: [190, 194, 200], mirror: 0.26, textured: true },
  ALUMINUM: { colour: [150, 153, 158], mirror: 0.3 },
  CHROME: { colour: [190, 195, 200], mirror: 0.5 },
  WINDSHIELD: { colour: [16, 22, 28], mirror: 0.35 },
  WINDOWMASK: { colour: [8, 8, 9] },
  DECAL: { colour: [255, 255, 255], textured: true, cut: true },
  HEADLIGHT: { colour: [150, 160, 170], mirror: 0.26 },
  HEADLIGHTREFLECTOR: { colour: [190, 196, 204], mirror: 0.3 },
  HEADLIGHTGLASS: { colour: [150, 165, 180], mirror: 0.4, glass: true },
  BRAKELIGHT: { colour: [120, 12, 14], mirror: 0.26 },
  BRAKELIGHTGLASS: { colour: [140, 16, 18], mirror: 0.4, glass: true },
  CLEARPLASTIC: { colour: [170, 180, 190], mirror: 0.4, glass: true },
  CARBONFIBRE: { colour: null, mirror: 0.32, carbon: true },
  BRAKEDISC: { colour: [110, 110, 112] },
  CALIPER: { colour: [60, 60, 64] },
  MIRROR: { colour: null, mirror: 0.3 }, // the painted shell of a bought mirror
  MOLDINGS: { colour: [30, 31, 33] },
  EXHAUST_TIP: { colour: [160, 164, 170], mirror: 0.35 },
  DULLENGINE: { colour: [74, 76, 80], mirror: 0.12 },
};
const SHADERS = new Map([
  ...Object.keys(MATERIALS).map((n) => [nfs.nameHash(n), n]),
  // Two shaders whose names are not known: they are told apart by where they lie on the models.
  [0xa7366ae6, 'PAINTED'], [0xb57aef2e, 'CARBONFIBRE'],
]);
// Lamp models name stand-in textures; the chosen lamp style brings the pictures for them.
const LAMP_PICTURES = new Map(['HEADLIGHT', 'BRAKELIGHT'].flatMap((lamp) => ['LEFT', 'RIGHT'].flatMap((side) => [
  [nfs.nameHash(`${lamp}_${side}`), '_OFF'], [nfs.nameHash(`${lamp}_GLASS_${side}`), '_GLASS_OFF'],
])));
// The stand-in between two tail lamps shows the strip of the dealer's lamps.
const MIDDLE_PICTURE = 0x7521dd8e;
// Decal layout models name a numbered stand-in picture per position.
const DECAL_QUADS = new Map(Array.from({ length: 8 }, (_, i) => [nfs.nameHash(`DUMMY_DECAL${i + 1}`), i]));
const ON_WINDOW = new Set(['windshield', 'rearWindow']);
const METALS = new Set(['ALUMINUM', 'CHROME', 'MAGSILVER', 'MAGCHROME', 'MAGGUNMETAL', 'USER_RIMS']);
const MARKER = {
  spoiler: nfs.nameHash('SPOILER'), roofScoop: nfs.nameHash('ROOF_SCOOP'), mirrorLeft: 0x9b971511, mirrorRight: 0x0ee87ec4,
  exhaustLeft: nfs.nameHash('LEFT_EXHAUST'), exhaustRight: nfs.nameHash('RIGHT_EXHAUST'),
};

/** Moves a point of a part onto a mount point. */
const onMarker = (m) => (p, n) => [
  [0, 1, 2].map((i) => p[0] * m[i] + p[1] * m[4 + i] + p[2] * m[8 + i] + m[12 + i]),
  [0, 1, 2].map((i) => n[0] * m[i] + n[1] * m[4 + i] + n[2] * m[8 + i]),
];
const shiftTo = (m) => (p, n) => [[p[0] + m[12], p[1] + m[13], p[2] + m[14]], n];

const middleY = (model) => {
  let low = Infinity, high = -Infinity;
  for (let v = 1; v < model.vertices.length; v += 9) { low = Math.min(low, model.vertices[v]); high = Math.max(high, model.vertices[v]); }
  return (low + high) / 2;
};

export async function openCar3d(source, data, carId) {
  const car = data.cars[carId];
  const packs = new Map();
  const loadPack = (path, kind) => {
    if (!packs.has(path)) {
      packs.set(path, source.read(path).then((bytes) => kind(bytes)).catch(() => null));
    }
    return packs.get(path);
  };
  const geometry = (folder, file = 'GEOMETRY.BIN') => loadPack(`CARS/${folder}/${file}`, nfs.geometry);
  const own = await geometry(carId);
  if (!own) throw new Error(`CARS/${carId}/GEOMETRY.BIN`);
  const texturePacks = (await Promise.all([`CARS/${carId}/TEXTURES.BIN`, 'CARS/TEXTURES.BIN', 'CARS/WHEELS/TEXTURES.BIN']
    .map((path) => loadPack(path, nfs.textures)))).filter(Boolean);

  const models = new WeakMap();
  function model(pack, key) {
    if (!pack || !pack.entries.has(key)) return null;
    if (!models.has(pack)) models.set(pack, new Map());
    const cache = models.get(pack);
    if (!cache.has(key)) {
      let found = null;
      try { found = nfs.part(pack.block(key)); } catch { /* A model this reader cannot take is left out. */ }
      cache.set(key, found);
    }
    return cache.get(key);
  }

  const pictures = new Map();
  function picture(key) {
    if (!pictures.has(key)) {
      const pack = texturePacks.find((p) => p.entries.has(key));
      let found = null;
      try { found = pack ? nfs.image(pack.block(key)) : null; } catch { /* Unknown format: drawn plain. */ }
      pictures.set(key, found);
    }
    return pictures.get(key);
  }

  const base = model(own, nfs.nameHash(`${carId}_BASE_A`));
  const mounts = nfs.markers(own.block(nfs.nameHash(`${carId}_BASE_A`)) ?? new Uint8Array(0));

  /** Triangle groups of one model: {position, normal, uv, colour, mirror, texture, role, carbon, cut, tag}. */
  function add(groups, found, { tag, paint = 'skin', carbon = false, move, lamps, wheel, tips }) {
    if (!found) return;
    for (const g of found.groups) {
      const kind = SHADERS.get(g.shader);
      if (wheel && kind === 'PLAINNOTHING') continue;
      let material = MATERIALS[kind] ?? { colour: [22, 23, 25] };
      let texture = material.textured ? picture(g.texture) : null;
      let role = null;
      if (kind === 'CARSKIN' || kind === 'PAINTED' || kind === 'MIRROR' || material.carbon) role = paint;
      else if (kind === 'EXHAUST_TIP') role = 'exhaust';
      else if (kind === 'CALIPER') role = 'caliper';
      else if (kind === 'WINDSHIELD') role = 'glass';
      else if (wheel && METALS.has(kind)) role = 'rim';
      else if (tips && METALS.has(kind)) role = 'exhaust';
      const suffix = LAMP_PICTURES.get(g.texture);
      const middle = g.texture === MIDDLE_PICTURE;
      if (lamps && (suffix || middle) && kind !== 'CARSKIN' && kind !== 'DULLPLASTIC') {
        texture = middle ? picture(extend(lamps.stock, '_OFF')) : picture(extend(lamps.key, suffix));
        // A style without a cover picture has no cover.
        if (!texture && material.glass) continue;
        if (texture) material = { colour: [255, 255, 255], mirror: material.mirror ?? 0.2, glass: material.glass };
        role = lamps.role;
      }
      // The woven lining inside a headlight is its reflector, not a carbon panel of the body.
      const lining = lamps?.role === 'lamp' && material.carbon;
      if (lining) role = 'reflector';
      const shape = shapeOf(found, g, move);
      if (!shape) continue;
      groups.push({ ...shape, colour: (!texture && material.bare) || material.colour || [128, 130, 134], mirror: material.mirror ?? 0.04, texture, role, carbon: !lining && (carbon || !!material.carbon), cut: !!material.cut, glass: !!material.glass, tag, kind });
    }
  }

  /** The triangles of one group of a model, moved if asked. */
  function shapeOf(found, g, move) {
    const count = g.count - (g.count % 3);
    if (!count) return null;
    const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    for (let k = 0; k < count; k++) {
      const v = found.indices[g.start + k] * 9;
      let p = [found.vertices[v], found.vertices[v + 1], found.vertices[v + 2]];
      let n = [found.vertices[v + 3], found.vertices[v + 4], found.vertices[v + 5]];
      if (move) [p, n] = move(p, n);
      position.set(p, k * 3);
      normal.set(n, k * 3);
      uv.set([found.vertices[v + 7], found.vertices[v + 8]], k * 2);
    }
    return { position, normal, uv };
  }

  /** The key a model is stored under and whether it is the carbon version of that model. */
  function chosen(planner, keys, id) {
    const option = planner.current(planner.item(id), keys);
    const key = keys[planner.item(id).slots[0]];
    if (!option) return { option: null, key, model: key, carbon: false };
    if (option.carbon === key) return { option, key, model: option.entry.k, carbon: true };
    const entry = option.sizes?.find((s) => s.key === key)?.entry ?? option.entry;
    return { option, key, entry, model: entry?.cf ?? key, carbon: entry?.cf !== undefined };
  }

  const carbonChosen = (planner, keys, id) => {
    const name = planner.current(planner.item(id), keys)?.name;
    return !!name && name !== 'CARBON FIBRE NONE';
  };

  const ownKey = (name) => nfs.nameHash(`${carId}_${name}_A`);
  /** Adds a part of the car under its key, whole or in two halves. */
  function addOwn(groups, key, options, suffixes = ['_A', '_B']) {
    const suffix = suffixes.find((s) => own.entries.has(extend(key, s)));
    if (suffix) return add(groups, model(own, extend(key, suffix)), options);
    for (const side of ['_LEFT_A', '_RIGHT_A']) add(groups, model(own, extend(key, side)), options);
  }

  /**
   * The triangle groups of a planned car. With `only`, just the parts of that item (for its picture:
   * one wheel, one mirror).
   */
  async function scene(planner, keys, only) {
    const groups = [];
    const want = (tag) => !only || only === tag || only === 'widebody' || only === 'vinyl';
    const kit = planner.kitOf(keys);
    const kitCarbon = carbonChosen(planner, keys, 'carbonBody');
    const doorCarbon = carbonChosen(planner, keys, 'carbonDoors');

    if (!only || only === 'widebody' || only === 'vinyl') {
      add(groups, base, {});
      for (const name of ['KIT00_ROOF', 'KIT00_ATTACHMENT1', 'KIT00_ATTACHMENT2']) add(groups, model(own, ownKey(name)), {});
      addOwn(groups, keys[10], { carbon: carbonChosen(planner, keys, 'carbonTrunk') });
      if (kit) addOwn(groups, keys[6], { tag: 'widebody', carbon: kitCarbon });
      else {
        for (const name of ['KIT00_FENDER', 'KIT00_QUARTER']) add(groups, model(own, ownKey(name)), {});
        addOwn(groups, keys[5], {});
      }
      addOwn(groups, keys[17], { carbon: doorCarbon });
      addOwn(groups, keys[18], { carbon: doorCarbon });
    }

    if (!kit) {
      for (const [id, slot] of [['frontBumper', 1], ['rearBumper', 2], ['skirt', 11]]) {
        if (want(id)) addOwn(groups, keys[slot], { tag: id, carbon: kitCarbon });
      }
    }
    if (want('hood')) {
      const hood = chosen(planner, keys, 'hood');
      addOwn(groups, hood.model, { tag: 'hood', carbon: hood.carbon || carbonChosen(planner, keys, 'carbonHood') });
    }
    for (const [id, cls] of [['headlights', 14], ['taillights', 15]]) {
      if (!want(id)) continue;
      const lamp = chosen(planner, keys, id);
      const stock = car.parts.find((p) => p.c === cls && p.n === 'STOCK')?.tx;
      const lamps = lamp.entry?.tx ? { key: lamp.entry.tx, stock: stock ?? lamp.entry.tx, role: id === 'headlights' ? 'lamp' : null } : null;
      addOwn(groups, lamp.model, { tag: id, lamps });
    }
    if (only === 'engine') addOwn(groups, chosen(planner, keys, 'engine').model, { tag: 'engine' });

    if (want('spoiler')) {
      const spoiler = chosen(planner, keys, 'spoiler');
      if (own.entries.has(extend(spoiler.model, '_A'))) addOwn(groups, spoiler.model, { tag: 'spoiler', carbon: spoiler.carbon });
      else {
        const pack = await geometry(car.spoiler);
        const mount = mounts.get(MARKER.spoiler);
        if (mount) add(groups, model(pack, extend(spoiler.model, '_A')), { tag: 'spoiler', paint: 'spoiler', carbon: spoiler.carbon, move: onMarker(mount) });
      }
    }
    if (want('roofScoop')) {
      const scoop = chosen(planner, keys, 'roofScoop');
      const mount = mounts.get(MARKER.roofScoop);
      const pack = await geometry('ROOF');
      if (mount) add(groups, model(pack, extend(scoop.model, '_A')), { tag: 'roofScoop', paint: 'roof', carbon: scoop.carbon, move: onMarker(mount) });
    }
    if (want('mirrors')) {
      const mirrors = chosen(planner, keys, 'mirrors');
      const style = mirrors.option?.entry?.m;
      if (!style) {
        for (const side of only === 'mirrors' ? ['LEFT'] : ['LEFT', 'RIGHT']) add(groups, model(own, ownKey(`KIT00_${side}_SIDE_MIRROR`)), { tag: 'mirrors' });
      } else {
        const pack = await geometry(car.mirrors);
        const type = car.mirrors.replace('MIRRORS_', '');
        const carbon = style.endsWith('_CF') || mirrors.option.carbon === mirrors.key;
        for (const side of only === 'mirrors' ? ['LEFT'] : ['LEFT', 'RIGHT']) {
          const found = model(pack, nfs.nameHash(`MIRROR_${type}_${side}_STYLE${style.slice(0, 2)}_A`));
          const mount = mounts.get(side === 'LEFT' ? MARKER.mirrorLeft : MARKER.mirrorRight);
          // A model made for the right side needs no mirroring by its mount point.
          if (found && mount) add(groups, found, { tag: 'mirrors', paint: 'mirror', carbon, move: side === 'RIGHT' && middleY(found) < 0 ? shiftTo(mount) : onMarker(mount) });
        }
      }
    }
    if (want('exhaust')) {
      const exhaust = chosen(planner, keys, 'exhaust');
      const isOwn = own.entries.has(extend(exhaust.model, '_A'));
      const found = model(isOwn ? own : await geometry('EXHAUST'), extend(exhaust.model, '_A'));
      const rear = kit ? keys[6] : keys[2];
      const block = own.block(extend(rear, '_A'));
      const places = block ? nfs.markers(block) : new Map();
      const at = [MARKER.exhaustLeft, MARKER.exhaustRight].map((k) => places.get(k)).filter(Boolean);
      if (only === 'exhaust') add(groups, found, { tag: 'exhaust', tips: true });
      else for (const mount of at) add(groups, found, { tag: 'exhaust', tips: true, move: shiftTo(mount) });
    }
    if (want('rims') || want('brakes')) {
      const places = only === 'rims' || only === 'brakes' ? [car.wheels[0]] : car.wheels;
      const rim = chosen(planner, keys, 'rims');
      const brake = chosen(planner, keys, 'brakes');
      const rimPack = rim.entry?.f ? await geometry('WHEELS', `GEOMETRY_${rim.entry.f}.BIN`) : own;
      const brakePack = own.entries.has(extend(brake.model, '_A')) ? own : await geometry('BRAKES');
      // A rim from a mod has no model here: the dealer's wheel stands in, so the car never loses its wheels.
      const wheelModel = model(rimPack, extend(rim.model, '_A')) ?? model(own, extend(planner.stock[29], '_A'));
      const brakeModel = model(brakePack, extend(brake.model, '_A'));
      for (const [x, y, z] of places) {
        const side = y > 0 ? 1 : -1;
        const turn = (found, inward) => {
          if (!found) return null;
          const middle = middleY(found);
          return (p, n) => [[p[0] * -side + x, (p[1] - middle) * -side + y - side * inward, p[2] + z], [n[0] * -side, n[1] * -side, n[2]]];
        };
        if (want('rims') && only !== 'brakes') add(groups, wheelModel, { tag: 'rims', wheel: true, move: turn(wheelModel, 0.01) });
        if (want('brakes') && only !== 'rims') add(groups, brakeModel, { tag: 'brakes', move: turn(brakeModel, 0.07) });
      }
    }
    if (!only) addDecals(groups, planner, keys);
    return groups;
  }

  /** The picture of a decal; the windows take the long shape. */
  const decalPicture = (option, onWindow) => {
    const name = option?.entry?.h;
    return name ? picture(extend(name, onWindow ? '_WIDE' : '_RECT')) ?? picture(extend(name, '_WIDE')) : null;
  };

  /** Each chosen decal on the stand-in quad its layout model has for that position. */
  function addDecals(groups, planner, keys) {
    for (const place of DECAL_PLACES) {
      const { layout, positions } = planner.decalPlace(place, keys);
      const key = keys[layout.slots[0]];
      const found = ['_A', '', '_B'].map((suffix) => model(own, suffix ? extend(key, suffix) : key)).find(Boolean);
      for (const g of found?.groups ?? []) {
        const position = positions[DECAL_QUADS.get(g.texture)];
        const texture = position && decalPicture(planner.current(position, keys), ON_WINDOW.has(place.id));
        if (!texture) continue;
        // A hair above the paint, or the two surfaces flicker through each other.
        const lift = (p, n) => [p.map((v, i) => v + n[i] * 0.004), n];
        const shape = shapeOf(found, g, lift);
        if (shape) groups.push({ ...shape, colour: [255, 255, 255], mirror: 0.06, texture, role: null, carbon: false, cut: true, glass: false, tag: 'decals', place: place.id, spot: DECAL_QUADS.get(g.texture) });
      }
    }
  }

  /** The paint with its vinyls as one picture, or null while there is no vinyl. */
  async function skin(planner, keys) {
    const layers = [];
    for (const item of planner.categories.find((c) => c.id === 'vinyls').items) {
      const option = planner.current(item, keys);
      if (!option?.texture) continue;
      const pack = await loadPack(`CARS/${carId}/VINYLS.BIN`, nfs.textures);
      const read = (name) => {
        const block = pack?.block(nfs.nameHash(name));
        return block ? nfs.image(block) : null;
      };
      const image = read(`${carId}_${option.texture}`);
      if (!image) continue;
      layers.push({ picture: image, mask: read(`${carId}_${option.texture}_MASK`), colours: item.colours.map((c) => colourOf(planner, keys, c.id) ?? [255, 255, 255]), gloss: game?.glossOf.get(keys[item.colours[0].slots[0]]) });
    }
    return layers.length ? composeSkin(512, lookOf(planner, keys).body.colour, layers, game?.glossOf.get(keys[planner.item('paint').slots[0]]) ?? 255) : null;
  }

  // Where the folder holds the program too, its car shader draws the car.
  const game = await openGameShader(source).catch(() => null);

  // And the garage it stands in.
  const room = await source.read('FRONTEND/PLATFORMS/Crib01.BIN').then(platformModels).catch(() => null);

  return { carId, scene, skin, decalPicture, game, room };
}
