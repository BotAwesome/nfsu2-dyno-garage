// Random looks. Only parts the planner offers for the car come up, so every throw can be written into
// a savegame.
import { DECAL_PLACES } from './model.js';

const FOLLOWS_BODY = ['spoilerPaint', 'mirrorPaint', 'roofPaint', 'audioPaint'];
const CARBON_PANELS = ['carbonBody', 'carbonHood', 'carbonDoors', 'carbonTrunk'];

/**
 * `keys` with new choices: in one category, or with `only` left out on everything one can see on the
 * car. `random` answers numbers from 0 up to 1.
 */
export function randomLook(planner, keys, only, random = Math.random) {
  let next = [...keys];
  const chance = (share) => random() < share;
  const any = (list) => list[Math.floor(random() * list.length)];
  /** The choices that are a part: not "no vinyl", not the nameless one of the dealer. */
  const named = (item) => planner.options(item).filter((o) => o.name !== null);
  const put = (item, option) => {
    if (!option) return;
    let key = option.sizes ? any(option.sizes).key : option.key;
    if (option.carbon !== undefined && chance(0.15)) key = option.carbon;
    next = planner.choose(item, next, key);
  };
  const dealer = (item) => { next = planner.choose(item, next, planner.stock[item.slots[0]]); };
  /** A new choice with that probability, else back to the dealer's. */
  const sometimes = (item, share) => (chance(share) ? put(item, any(named(item))) : dealer(item));
  const itemsOf = (id) => planner.categories.find((c) => c.id === id).items;

  const throws = {
    body: () => {
      for (const item of itemsOf('body')) {
        if (item.id === 'widebody') {
          const wide = chance(0.25);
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
        else if (CARBON_PANELS.includes(item.id)) sometimes(item, 0.12);
        else put(item, any(named(item)));
      }
    },
    vinyls: () => {
      for (const layer of itemsOf('vinyls')) {
        if (layer.layer === 0 || (layer.layer === 1 && chance(0.35))) {
          put(layer, any(named(layer)));
          for (const colour of layer.colours) put(colour, any(named(colour)));
        } else next = planner.choose(layer, next, 0);
      }
    },
    decals: () => {
      for (const place of DECAL_PLACES) {
        const { layout } = planner.decalPlace(place, next);
        if (layout.fixed.length) next = planner.choose(layout, next, any(layout.fixed).key);
        for (const position of planner.decalPlace(place, next).positions) {
          if (chance(0.5)) put(position, any(named(position)));
          else next = planner.choose(position, next, 0);
        }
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
  for (const id of ['body', 'wheels', 'paint', 'vinyls']) throws[id]();
  for (const item of itemsOf('extras')) {
    if (item.id === 'neon') sometimes(item, 0.6);
    else if (item.id === 'headlightColour') sometimes(item, 0.5);
  }
  return next;
}
