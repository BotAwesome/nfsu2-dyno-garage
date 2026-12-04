// Random looks. Only parts the planner offers for the car come up, so every throw can be written into
// a savegame.
import { DECAL_PLACES } from './model.js';

const FOLLOWS_BODY = ['spoilerPaint', 'mirrorPaint', 'roofPaint', 'audioPaint'];
const CARBON_PANELS = ['carbonBody', 'carbonHood', 'carbonDoors', 'carbonTrunk'];

/** What the player can set for a throw of the whole car. */
export const AREAS = ['body', 'wheels', 'paint', 'vinyls', 'decals', 'extras', 'audio'];
export const CHOICES = { widebody: ['never', 'sometimes', 'always'], layers: ['any', 1, 2, 3, 4], decals: ['none', 'few', 'many'] };
/** `off` names single items and decal places (`decal-hood`) that a throw leaves as they are. */
export const DEFAULT_SETTINGS = { areas: AREAS.filter((a) => a !== 'audio'), widebody: 'sometimes', layers: 'any', decals: 'few', carbon: true, off: [] };

/** Stored settings with everything unknown replaced by the default. */
export function cleanSettings(found) {
  const choice = (name) => (CHOICES[name].includes(found?.[name]) ? found[name] : DEFAULT_SETTINGS[name]);
  return {
    areas: Array.isArray(found?.areas) ? AREAS.filter((a) => found.areas.includes(a)) : DEFAULT_SETTINGS.areas,
    widebody: choice('widebody'), layers: choice('layers'), decals: choice('decals'),
    carbon: typeof found?.carbon === 'boolean' ? found.carbon : DEFAULT_SETTINGS.carbon,
    off: Array.isArray(found?.off) ? [...new Set(found.off.filter((id) => typeof id === 'string'))] : [],
  };
}

const pickOf = (list, random) => list[Math.floor(random() * list.length)];

/** The key of a thrown choice: one of a rim's sizes, now and then the carbon copy. */
const keyOf = (option, random, carbon = true) => {
  if (carbon && option.carbon !== undefined && random() < 0.15) return option.carbon;
  return option.sizes ? pickOf(option.sizes, random).key : option.key;
};

/** `keys` with another choice for one item; a vinyl layer gets a new picture and new colours. */
export function randomPart(planner, keys, item, random = Math.random) {
  const now = planner.current(item, keys);
  const named = planner.options(item).filter((o) => o.name !== null);
  const others = named.filter((o) => o !== now);
  const found = others.length ? others : planner.options(item).filter((o) => o !== now);
  let next = found.length ? planner.choose(item, keys, keyOf(pickOf(found, random), random)) : [...keys];
  for (const colour of item.colours ?? []) next = randomPart(planner, next, colour, random);
  return next;
}

/** New decals for one place: a layout and a decal on most of its positions. */
export function randomPlace(planner, keys, place, random = Math.random, share = 0.7) {
  let next = [...keys];
  const { layout } = planner.decalPlace(place, next);
  if (layout.fixed.length) next = planner.choose(layout, next, pickOf(layout.fixed, random).key);
  for (const position of planner.decalPlace(place, next).positions) {
    if (random() < share) next = randomPart(planner, next, position, random);
    else next = planner.choose(position, next, 0);
  }
  return next;
}

/**
 * `keys` with new choices: in one category, or with `only` left out in all areas of the settings, on
 * everything one can see on the car. `random` answers numbers from 0 up to 1.
 */
export function randomLook(planner, keys, only, random = Math.random, settings = DEFAULT_SETTINGS) {
  let next = [...keys];
  const chance = (share) => random() < share;
  const any = (list) => pickOf(list, random);
  /** The choices that are a part: not "no vinyl", not the nameless one of the dealer. */
  const named = (item) => planner.options(item).filter((o) => o.name !== null);
  const put = (item, option) => {
    if (option) next = planner.choose(item, next, keyOf(option, random, settings.carbon));
  };
  const dealer = (item) => { next = planner.choose(item, next, planner.stock[item.slots[0]]); };
  /** A new choice with that probability, else back to the dealer's. */
  const sometimes = (item, share) => (chance(share) ? put(item, any(named(item))) : dealer(item));
  const off = new Set(settings.off);
  const itemsOf = (id) => planner.categories.find((c) => c.id === id).items.filter((item) => !off.has(item.id));

  const throws = {
    body: () => {
      for (const item of itemsOf('body')) {
        if (item.id === 'widebody') {
          const wide = settings.widebody === 'always' || (settings.widebody === 'sometimes' && chance(0.25));
          const found = planner.options(item).filter((o) => !!o.entry?.w === wide);
          if (found.length) next = planner.choose(item, next, any(found).key);
        } else put(item, any(named(item)));
      }
    },
    wheels: () => itemsOf('wheels').forEach((item) => put(item, any(named(item)))),
    paint: () => {
      for (const item of itemsOf('paint')) {
        // Parts mostly keep the body's colour and few panels are bare carbon: it looks like one car.
        if (FOLLOWS_BODY.includes(item.id)) sometimes(item, 0.2);
        else if (CARBON_PANELS.includes(item.id)) sometimes(item, settings.carbon ? 0.12 : 0);
        else put(item, any(named(item)));
      }
    },
    vinyls: () => {
      // The bottom layer always, each one above it less often.
      for (const layer of itemsOf('vinyls')) {
        const filled = settings.layers === 'any' ? chance([1, 0.5, 0.3, 0.15][layer.layer]) : layer.layer < settings.layers;
        if (filled) {
          put(layer, any(named(layer)));
          for (const colour of layer.colours) put(colour, any(named(colour)));
        } else next = planner.choose(layer, next, 0);
      }
    },
    decals: () => {
      // None: bare. Few: some places, partly filled, or the car drowns in them. Many: every place, nearly full.
      const places = DECAL_PLACES.filter((place) => !off.has(`decal-${place.id}`));
      for (const place of places) for (let i = 0; i < 8; i++) next[place.first + i] = 0;
      for (const place of settings.decals === 'none' ? [] : places) {
        if (settings.decals === 'many') next = randomPlace(planner, next, place, random, 0.85);
        else if (chance(0.35)) next = randomPlace(planner, next, place, random, 0.4);
      }
    },
    extras: () => {
      for (const item of itemsOf('extras')) {
        if (item.id.startsWith('neon')) sometimes(item, item.id === 'neon' ? 0.6 : 0.35);
        else put(item, any(named(item)));
      }
    },
    audio: () => itemsOf('audio').forEach((item) => put(item, any(named(item)))),
  };

  if (only) {
    throws[only]();
    return next;
  }
  for (const id of AREAS.filter((a) => settings.areas.includes(a))) {
    // Of the extras only what shows on the standing car.
    if (id !== 'extras') throws[id]();
    else {
      for (const item of itemsOf('extras')) {
        if (item.id === 'neon') sometimes(item, 0.6);
        else if (item.id === 'headlightColour') sometimes(item, 0.5);
      }
    }
  }
  return next;
}
