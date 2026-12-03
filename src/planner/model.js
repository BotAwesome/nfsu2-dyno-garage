// A planned car is the 170 part keys a savegame stores for it. This module knows which key slot offers
// which parts and what else changes with a choice. Slot numbers and meanings follow the game's own list
// of slot names (speed2.exe) and its table of collections per slot (GLOBALB.BUN, chunk 0x34607).

export const SLOT_COUNT = 170;
export const LAYERS = 4;
export const COLOURS_PER_LAYER = 3;
const WIDEBODY = 6;
const DOORS = [17, 18, 19, 20, 21, 22];
const vinylSlot = (layer) => 64 + layer;
const vinylColourSlot = (layer, colour) => 77 + 4 * layer + colour;

/** Where decals go: layout slot, its class, the first of its eight decal slots, and the widebody's own layout. */
export const DECAL_PLACES = [
  { id: 'hood', layout: 52, cls: 37, first: 97 },
  { id: 'windshield', layout: 53, cls: 38, first: 105 },
  { id: 'rearWindow', layout: 54, cls: 39, first: 113 },
  { id: 'doorLeft', layout: 55, cls: 40, first: 121, wide: { layout: 59, cls: 44 } },
  { id: 'doorRight', layout: 56, cls: 41, first: 129, wide: { layout: 60, cls: 45 } },
  { id: 'quarterLeft', layout: 57, cls: 42, first: 137, wide: { layout: 61, cls: 46 } },
  { id: 'quarterRight', layout: 58, cls: 43, first: 145, wide: { layout: 62, cls: 47 } },
];

const span = (first, count) => Array.from({ length: count }, (_, i) => first + i);
/** Eight positions on each of the seven places. */
const DECAL_SLOTS = span(97, 8 * DECAL_PLACES.length);

const part = (id, slots, source, extra) => ({ id, slots: [slots].flat(), source, ...extra });
const own = (cls) => ({ own: cls });
const mixed = (cls, shared) => ({ own: cls, shared });
const shared = (name, cls) => ({ shared: name, cls });
const BODY_PAINT = { shared: 'PAINT', cls: 48, only: (n) => !/^(HOSES|MUFFLERS)_/.test(n), paint: true };

const CATEGORIES = [
  {
    id: 'body',
    items: [
      part('widebody', WIDEBODY, own(6)),
      part('frontBumper', 1, own(1), { narrow: true }),
      part('rearBumper', 2, own(2), { narrow: true }),
      part('skirt', 11, own(11), { narrow: true }),
      part('hood', 9, own(9)),
      part('spoiler', 12, mixed(12, 'spoiler')),
      part('roofScoop', 7, shared('ROOF')),
      part('mirrors', 32, mixed(30, 'mirrors')),
      part('headlights', 14, own(14)),
      part('taillights', 15, own(15)),
      part('exhaust', 16, mixed(16, 'EXHAUST')),
      part('engine', 13, own(13)),
    ],
  },
  {
    id: 'wheels',
    items: [
      part('rims', [29, 30], { rims: true }),
      part('rimPaint', 73, shared('RIM_PAINT'), { colour: true }),
      // Cars the game saved with bought brakes keep slot 28 at the dealer's part.
      part('brakes', 27, mixed(27, 'BRAKES')),
      part('caliperPaint', 70, shared('CALIPER_PAINT'), { colour: true }),
    ],
  },
  {
    id: 'paint',
    items: [
      part('paint', 63, BODY_PAINT, { colour: true }),
      part('spoilerPaint', 69, BODY_PAINT, { colour: true, asBody: true }),
      part('mirrorPaint', 76, BODY_PAINT, { colour: true, asBody: true }),
      part('roofPaint', 75, BODY_PAINT, { colour: true, asBody: true }),
      part('exhaustPaint', 71, { shared: 'PAINT', cls: 48, only: (n) => n.startsWith('MUFFLERS_') }, { colour: true }),
      part('enginePaint', 68, { shared: 'PAINT', cls: 48, only: (n) => n.startsWith('HOSES_') }, { colour: true }),
      part('audioPaint', 72, BODY_PAINT, { colour: true, asBody: true }),
      part('tint', 153, shared('WINDOW_TINT')),
      part('carbonBody', 93, shared('CARBON')),
      part('carbonHood', 94, shared('CARBON')),
      part('carbonDoors', 95, shared('CARBON')),
      part('carbonTrunk', 96, shared('CARBON')),
    ],
  },
  { id: 'vinyls', items: [] },
  { id: 'decals', items: [] },
  {
    id: 'extras',
    items: [
      part('neon', 154, shared('NEON'), { colour: true }),
      part('neonEngine', 155, shared('NEON'), { colour: true }),
      part('neonCabin', 156, shared('NEON'), { colour: true }),
      part('neonTrunk', 157, shared('NEON'), { colour: true }),
      part('neonFrame', 158, shared('CABIN_NEON')),
      part('headlightColour', 159, shared('HEADLIGHT_COLOUR'), { colour: true }),
      part('doorStyle', 160, shared('DOORS')),
      part('hydraulics', 161, shared('HYDRAULICS')),
      part('nosPurge', 162, shared('NOS_PURGE')),
      part('hud', 163, shared('CUSTOM_HUD')),
      part('hudBacking', 164, shared('GAUGE_COLOUR'), { colour: true }),
      part('hudNeedle', 165, shared('GAUGE_COLOUR'), { colour: true }),
      part('hudText', 166, shared('GAUGE_COLOUR'), { colour: true }),
    ],
  },
  { id: 'audio', items: [part('audioLayout', 34, own(60))] },
];
const AUDIO_CLASSES = [61, 61, 62, 62, 63, 63, 61, 61, 61, 61, 62, 62];

/** The slots a look consists of; the rest of a record belongs to the car it is on. */
export const LOOK_SLOTS = [...new Set([
  ...CATEGORIES.flatMap((c) => c.items.flatMap((i) => i.slots)), ...DOORS,
  ...span(35, AUDIO_CLASSES.length), ...span(52, 11), ...span(64, LAYERS), ...span(77, 4 * LAYERS), ...DECAL_SLOTS,
])].sort((a, b) => a - b);

const VINYL_GROUPS = [
  ['flame', /^FLAME/], ['tribal', /^TRIBAL/], ['tear', /^TEAR/], ['stripe', /^STRIPE/], ['lightning', /^LIGHTNG/],
  ['liquid', /^LIQUID/], ['modern', /^MODERN/], ['wild', /^WILD/], ['body', /^BODY/], ['hoodArt', /^(TOP|HOOD)_/],
  ['unique', /^UNIQUE/], ['art', /^ART/], ['flag', /^FLAG/], ['brand', /^AEM/], ['contest', /^CONTEST/],
];
export const vinylGroup = (texture) => VINYL_GROUPS.find(([, re]) => re.test(texture))?.[0] ?? 'promo';

const paintGroup = (name) => (name.startsWith('GLOSS') ? 'gloss' : name.startsWith('METAL') ? 'metal' : name.startsWith('PEARL') ? 'pearl' : 'special');

function option(entry) {
  return { key: entry.k, name: entry.n, level: entry.l ?? 0, rgb: entry.rgb ?? null, texture: entry.t ?? null, entry };
}

/** Carbon copies are not choices of their own: they hang on the part they copy. */
function fold(entries) {
  const options = entries.filter((e) => e.cf === undefined).map(option);
  const byKey = new Map(options.map((o) => [o.key, o]));
  for (const e of entries) {
    if (e.cf === undefined) continue;
    const base = byKey.get(e.cf);
    if (base) base.carbon = e.k;
    else options.push(option(e));
  }
  return options;
}

/** Rims come in several sizes: one choice per style, with the sizes that fit this car. */
function rimOptions(wheels, radius) {
  const styles = new Map();
  for (const w of wheels) {
    if (w.o !== radius) continue;
    const id = `${w.b}|${w.n}`;
    if (!styles.has(id)) styles.set(id, { name: w.n, brand: w.b, level: w.l ?? 0, rgb: null, texture: null, sizes: [] });
    const style = styles.get(id);
    if (!style.sizes.some((s) => s.size === w.i)) style.sizes.push({ size: w.i, key: w.k, entry: w });
  }
  return [...styles.values()].map((style) => {
    style.sizes.sort((a, b) => a.size - b.size);
    return { ...style, key: style.sizes[0].key, entry: style.sizes[0].entry };
  });
}

/** Everything the planner offers for one car. `data` is data/planner.json, `stock` data/stockcars.json. */
export function openPlanner(data, stock, carId) {
  const car = data.cars[carId];
  const base = stock[carId].keys;
  const ownParts = (cls) => car.parts.filter((p) => p.c === cls);
  const collection = (name) => data.shared[name === 'spoiler' ? car.spoiler : name === 'mirrors' ? car.mirrors : name] ?? [];

  const cache = new Map();
  const list = (id, make) => {
    if (!cache.has(id)) cache.set(id, make());
    return cache.get(id);
  };

  function entriesFor(source) {
    const entries = [];
    if (source.own !== undefined) entries.push(...ownParts(source.own));
    if (source.shared) {
      let found = collection(source.shared);
      if (source.cls !== undefined) found = found.filter((e) => e.c === source.cls);
      if (source.only) found = found.filter((e) => source.only(e.n));
      entries.push(...found);
    }
    return entries;
  }

  const baseOptions = (item) => list(item.id, () => {
    if (item.source.rims) {
      const stockRims = ownParts(28).map((e) => ({ ...option(e), brand: null }));
      return [...stockRims, ...rimOptions(data.shared.WHEELS, car.rim)];
    }
    if (item.source.vinyl) {
      const lacking = new Set(car.noVinyl);
      return data.shared.VINYL.filter((e) => !lacking.has(e.k)).map((e) => ({ ...option(e), group: vinylGroup(e.t) }))
        .sort((a, b) => a.texture.localeCompare(b.texture, 'en', { numeric: true }));
    }
    if (item.source.decal) {
      // Every brand is stored twice; savegames use the second one.
      const byName = new Map(data.shared.DECAL.map((e) => [e.n, e]));
      return [...byName.values()].map(option);
    }
    const options = fold(entriesFor(item.source));
    if (item.source.paint) for (const o of options) o.group = paintGroup(o.name);
    if (item.source.shared === 'NEON') for (const o of options) o.group = o.name.endsWith(' PULSE') ? 'pulse' : 'steady';
    return options;
  });

  /** The kit number of the widebody on this car, 0 without one. */
  const kitOf = (keys) => ownParts(6).find((e) => e.k === keys[WIDEBODY])?.w ?? 0;

  const vinylLayers = Array.from({ length: LAYERS }, (_, layer) => ({
    id: `vinyl${layer}`, slots: [vinylSlot(layer)], source: { vinyl: true }, layer,
    colours: Array.from({ length: COLOURS_PER_LAYER }, (__, c) => part(`vinyl${layer}colour${c}`, vinylColourSlot(layer, c), shared('PAINT', 49), { colour: true, layer, index: c })),
  }));

  /** The decal items of one place, as far as the chosen layout and widebody allow. */
  function decalPlace(place, keys) {
    const wide = kitOf(keys) > 0 && place.wide;
    const at = wide ? place.wide : place;
    const kit = kitOf(keys);
    const layouts = car.parts.filter((e) => e.c === at.cls && (!wide || e.w === kit));
    const layout = part(`decal-${place.id}`, at.layout, null, { fixed: layouts.map(option) });
    const chosen = layouts.find((e) => e.k === keys[at.layout]) ?? layouts[0];
    const count = Math.min(chosen?.d ?? 0, 8);
    const positions = Array.from({ length: count }, (_, j) => part(`decal-${place.id}-${j}`, place.first + j, { decal: true }, { index: j }));
    return { id: place.id, layout, positions };
  }

  const categories = CATEGORIES.map((c) => {
    if (c.id === 'vinyls') return { ...c, items: vinylLayers };
    if (c.id === 'audio') {
      return { ...c, items: [...c.items, ...AUDIO_CLASSES.map((cls, i) => part(`audio${i}`, 35 + i, shared('AUDIO', cls), { index: i }))] };
    }
    return c;
  });
  const items = new Map(categories.flatMap((c) => c.items.flatMap((i) => [i, ...(i.colours ?? [])])).map((i) => [i.id, i]));

  /** The choices of an item. The first one is what the dealer's car has, if that is not a listed part. */
  function options(item) {
    if (item.fixed) return item.fixed;
    // The same objects every time, so a choice can be told apart by identity.
    return list(`all ${item.id}`, () => {
      const found = baseOptions(item);
      const factory = base[item.slots[0]];
      if (item.source.vinyl || item.source.decal) return [{ key: 0, name: null, level: 0, rgb: null }, ...found];
      const listed = found.some((o) => o.key === factory || o.carbon === factory || o.sizes?.some((s) => s.key === factory));
      return listed ? found : [{ key: factory, name: null, level: 0, rgb: null }, ...found];
    });
  }

  /** The chosen option, or null for a part the planner does not know (a mod): it is left alone. */
  function current(item, keys) {
    const key = keys[item.slots[0]];
    return options(item).find((o) => o.key === key || o.carbon === key || o.sizes?.some((s) => s.key === key)) ?? null;
  }

  function choose(item, keys, key) {
    const next = [...keys];
    for (const slot of item.slots) next[slot] = key;
    if (item.slots[0] === WIDEBODY) fitWidebody(next);
    return next;
  }

  /** A widebody brings its own doors and door decal layouts. */
  function fitWidebody(keys) {
    const kit = kitOf(keys);
    for (const slot of DOORS) {
      const door = ownParts(slot).find((e) => (e.w ?? 0) === kit);
      keys[slot] = kit && door ? door.k : base[slot];
    }
    for (const place of DECAL_PLACES) {
      if (!place.wide) continue;
      const layout = kit ? car.parts.find((e) => e.c === place.wide.cls && e.w === kit) : null;
      keys[place.wide.layout] = layout ? layout.k : base[place.wide.layout];
    }
  }

  const layerSlots = (layer) => [vinylSlot(layer), ...Array.from({ length: COLOURS_PER_LAYER + 1 }, (_, c) => vinylColourSlot(layer, c))];
  function swapLayers(keys, a, b) {
    const next = [...keys];
    const other = layerSlots(b);
    layerSlots(a).forEach((slot, i) => {
      next[slot] = keys[other[i]];
      next[other[i]] = keys[slot];
    });
    return next;
  }

  /** Whether any decal position holds a decal, and the keys with all of them empty; layouts stay. */
  const hasDecals = (keys) => DECAL_SLOTS.some((slot) => keys[slot] !== 0);
  const clearDecals = (keys) => {
    const next = [...keys];
    for (const slot of DECAL_SLOTS) next[slot] = 0;
    return next;
  };

  /** Every item that is on the car right now, including the decal places that depend on other choices. */
  const allItems = (keys) => [
    ...[...items.values()],
    ...DECAL_PLACES.flatMap((p) => { const d = decalPlace(p, keys); return [d.layout, ...d.positions]; }),
  ];

  /** Items that differ from the dealer's car, as { item, option }. */
  const changes = (keys) => allItems(keys)
    .filter((item) => item.slots.some((slot) => keys[slot] !== base[slot]))
    .map((item) => ({ item, option: current(item, keys) }));

  /** Every key a slot of this car can hold, whichever other choices are on the car. */
  const keysOf = (item) => options(item).flatMap((o) => [o.key, o.carbon, ...(o.sizes?.map((s) => s.key) ?? [])]);
  function allows(slot, key) {
    const found = list(`slot ${slot}`, () => {
      const keys = new Set([base[slot]]);
      const add = (more) => more.forEach((k) => keys.add(k));
      for (const item of items.values()) if (item.slots.includes(slot)) add(keysOf(item));
      if (DOORS.includes(slot)) add(ownParts(slot).map((e) => e.k));
      for (const place of DECAL_PLACES) {
        if (slot === place.layout) add(ownParts(place.cls).map((e) => e.k));
        if (slot === place.wide?.layout) add(ownParts(place.wide.cls).map((e) => e.k));
      }
      if (slot >= 97 && slot < 153) add(keysOf(part('decal', slot, { decal: true })));
      // The fourth colour of a vinyl layer is not offered; it moves along when layers change places.
      const layer = (slot - 77) / 4;
      if (slot >= 77 && slot < 93 && slot % 4 === 0) add(keysOf(vinylLayers[Math.floor(layer)].colours[0]));
      return keys;
    });
    return found.has(key);
  }

  return { carId, stock: base, categories, item: (id) => items.get(id), options, current, choose, decalPlace, kitOf, swapLayers, hasDecals, clearDecals, allItems, changes, allows };
}

/**
 * Moves a look onto another car: shared parts keep their key, the car's own parts are matched by name.
 * Answers the new keys and how many choices the other car does not offer.
 */
export function transfer(from, keys, to) {
  let next = [...to.stock];
  let missing = 0;
  const wanted = from.changes(keys);
  // The widebody first: it decides which decal places exist.
  wanted.sort((a, b) => (b.item.id === 'widebody') - (a.item.id === 'widebody'));
  for (const { item, option: chosen } of wanted) {
    if (!chosen) { missing++; continue; }
    const target = to.allItems(next).find((i) => i.id === item.id);
    if (!target) { missing++; continue; }
    if (chosen.name === null) continue;
    const match = to.options(target).find((o) => o.key === chosen.key)
      ?? to.options(target).find((o) => o.name === chosen.name && (o.brand ?? null) === (chosen.brand ?? null) && (o.texture ?? null) === (chosen.texture ?? null));
    if (!match) { missing++; continue; }
    const exact = keys[item.slots[0]];
    let key = match.key;
    if (chosen.carbon === exact && match.carbon !== undefined) key = match.carbon;
    const size = chosen.sizes?.find((s) => s.key === exact)?.size;
    if (size !== undefined) key = match.sizes?.find((s) => s.size === size)?.key ?? key;
    next = to.choose(target, next, key);
  }
  return { keys: next, missing };
}
