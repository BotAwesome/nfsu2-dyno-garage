// Button presses that carry a tuning into the game by hand. Every candidate is played on the rebuilt
// menu, so neighbouring bars and gears that get pushed along are part of the plan.
import { bytesFromTune, tuneFromBytes } from '../save/tune.js';
import { byteAt, has, isGear, isGraph, openMenu, PAGES, press, shown } from './menu.js';
import { GEAR_IDS } from './tuning.js';
import { installedParts } from './build.js';

const MIDDLE = 100;

/** Decimal places the game shows. */
export const decimals = (id) => (isGear(id) ? 1 : 2);

const run = (menu, keys) => keys.reduce((m, k) => press(m, k.id, k.bar, k.key), menu);
const key = (id, k, bar = 0) => ({ id, bar, key: k });

/** The shortest way to bring one independent slider to a stored position, or as close as it gets. */
function planSingle(menu, id, target, mustReset) {
  const reset = { menu: press(menu, id, 0, 'Z'), keys: [key(id, 'Z')] };
  const layers = mustReset ? [[], [reset]] : [[{ menu, keys: [] }], [reset]];
  const seen = new Set();
  let best = null;
  for (let depth = 0; depth < layers.length && depth < 80; depth++) {
    for (const node of layers[depth]) {
      const byte = node.menu.bytes[id];
      if (seen.has(byte)) continue;
      seen.add(byte);
      const miss = Math.abs(byte - target);
      if (!best || miss < best.miss) best = { ...node, miss };
      if (!miss) return best;
      for (const k of ['L', 'R']) {
        const next = press(node.menu, id, 0, k);
        if (!seen.has(next.bytes[id])) (layers[depth + 1] ??= []).push({ menu: next, keys: [...node.keys, key(id, k)] });
      }
    }
  }
  return best;
}

/** All ways of holding one key, optionally after running into an end first. */
function* walks(menu, id) {
  const toEnd = (from, k) => {
    let at = { menu: from, keys: [] };
    for (let n = 0; n < 40; n++) {
      const next = press(at.menu, id, 0, k);
      if (next.bytes[id] === at.menu.bytes[id]) break;
      at = { menu: next, keys: [...at.keys, key(id, k)] };
    }
    return at;
  };
  const starts = [{ menu, keys: [] }, { menu: press(menu, id, 0, 'Z'), keys: [key(id, 'Z')] }, toEnd(menu, 'L'), toEnd(menu, 'R')];
  for (const start of starts) {
    for (const k of ['L', 'R']) {
      let at = start;
      for (let n = 0; n < 40; n++) {
        yield at;
        const next = press(at.menu, id, 0, k);
        if (next.bytes[id] === at.menu.bytes[id]) break;
        at = { menu: next, keys: [...at.keys, key(id, k)] };
      }
    }
  }
}

/** Gears push each other, so they are planned together: one gear at a time, as long as it helps. */
function planGears(menu, goal, ids) {
  const error = (m) => ids.reduce((sum, id) => sum + Math.abs(m.bytes[id] - goal.bytes[id]), 0);
  let at = { menu, keys: [] };
  for (let round = 0; round < 24 && error(at.menu); round++) {
    const order = [...ids].sort((a, b) => Math.abs(at.menu.bytes[b] - goal.bytes[b]) - Math.abs(at.menu.bytes[a] - goal.bytes[a]));
    let best = null;
    for (const id of order) {
      for (const walk of walks(at.menu, id)) {
        const miss = error(walk.menu);
        if (!best || miss < best.miss || (miss === best.miss && walk.keys.length < best.keys.length)) best = { ...walk, miss };
      }
      if (best.miss < error(at.menu)) break;
    }
    if (!best || best.miss >= error(at.menu)) break;
    at = { menu: best.menu, keys: [...at.keys, ...best.keys] };
  }
  return at;
}

/** Nine bars that drag each other along: always take the press (or pair) that gets closest. */
function descend(start, goal, id) {
  const ranges = goal.prep.curves[id === 23 ? 'ecu' : 'turbo'];
  const at = byteAt(id);
  const error = (m) => ranges.reduce((sum, r, i) => sum + ((m.bytes[at + i] - goal.bytes[at + i]) * (r.max - r.min)) ** 2, 0);
  const moves = [];
  for (let bar = 0; bar < 9; bar++) for (const k of ['L', 'R']) moves.push(key(id, k, bar));
  let best = { ...start, miss: error(start.menu) };
  for (let n = 0; n < 120 && best.miss > 0; n++) {
    const from = best;
    const singles = moves.map((move) => ({ menu: press(from.menu, id, move.bar, move.key), keys: [...from.keys, move] }))
      .filter((c) => c.menu !== from.menu);
    for (const c of singles) {
      const miss = error(c.menu);
      if (miss < best.miss) best = { ...c, miss };
    }
    if (best !== from) continue;
    for (const first of singles) {
      for (const move of moves) {
        const menu = press(first.menu, id, move.bar, move.key);
        const miss = error(menu);
        if (miss < best.miss) best = { menu, keys: [...first.keys, move], miss };
      }
    }
    if (best === from) break;
  }
  return best;
}

function planGraph(menu, goal, id, mustReset) {
  const reset = descend({ menu: press(menu, id, 0, 'Z'), keys: [key(id, 'Z')] }, goal, id);
  if (mustReset) return reset;
  const here = descend({ menu, keys: [] }, goal, id);
  const better = here.miss < reset.miss || (here.miss === reset.miss && here.keys.length <= reset.keys.length);
  return better ? here : reset;
}

/** Groups equal presses and notes what the screen shows after each group. */
function describe(menu, keys) {
  const steps = [];
  let at = menu;
  for (let i = 0; i < keys.length;) {
    const { id, bar, key: k } = keys[i];
    let count = 0;
    while (i < keys.length && keys[i].id === id && keys[i].bar === bar && keys[i].key === k) {
      at = press(at, id, bar, k);
      count++;
      i++;
    }
    const toEnd = k !== 'Z' && count >= 4 && press(at, id, bar, k).bytes[byteAt(id, bar)] === at.bytes[byteAt(id, bar)];
    steps.push({ id, bar, key: k, count, toEnd, value: shown(at, id, bar) });
  }
  return steps;
}

const partsOf = (game, config) => [...(config.parts ?? installedParts(game[config.dataset], config.levels))].sort((a, b) => a - b);

/** Whether parts have to be changed in the shop before the sliders are set. */
export function needsParts(game, from, to) {
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const uniques = (config) => Object.keys(config.uniques).filter((k) => config.uniques[k]).sort();
  return !same(partsOf(game, from), partsOf(game, to)) || !same(uniques(from), uniques(to));
}

/**
 * `from` is the car as it is in the game now ({ config, bytes }), `to` the wanted setup.
 * Answers, page by page in the order of the game's menu, the values before and after and the
 * presses that lead there.
 */
export function planTransfer(game, from, to, metric = true) {
  const reparts = needsParts(game, from.config, to.config);
  const before = openMenu(game, from.config, from.bytes, metric);
  const goal = openMenu(game, to.config, to.bytes ?? bytesFromTune(to.config.tune), metric);
  const start = openMenu(game, to.config, from.bytes, metric);
  let menu = start;
  const pages = [];

  for (const page of PAGES) {
    const ids = page.ids.filter((id) => has(goal, id));
    if (!ids.length) continue;
    const first = menu;
    let keys = [];
    const take = (plan) => {
      if (!plan.keys.length) return;
      menu = plan.menu;
      keys = [...keys, ...plan.keys];
    };
    // With new parts nobody knows where the sliders stand: every touched one starts from default.
    const touched = (i) => from.bytes[i] !== MIDDLE || goal.bytes[i] !== MIDDLE;
    const singles = page.key === 'drivetrain' ? ids.filter((id) => id === 9) : ids.filter((id) => !isGraph(id));
    for (const id of singles) {
      if (reparts ? touched(id) : menu.bytes[id] !== goal.bytes[id]) take(planSingle(menu, id, goal.bytes[id], reparts));
    }
    const gears = ids.filter(isGear);
    if (gears.length) {
      if (reparts) {
        const resets = gears.filter(touched).map((id) => key(id, 'Z'));
        take({ menu: run(menu, resets), keys: resets });
      }
      take(planGears(menu, goal, GEAR_IDS.filter((id) => gears.includes(id))));
    }
    for (const id of ids.filter(isGraph)) {
      const bars = Array.from({ length: 9 }, (_, i) => byteAt(id, i));
      if (reparts ? bars.some(touched) : bars.some((i) => menu.bytes[i] !== goal.bytes[i])) take(planGraph(menu, goal, id, reparts));
    }
    pages.push({ key: page.key, ids, keys, steps: describe(first, keys) });
  }

  for (const page of pages) {
    page.rows = page.ids.flatMap((id) => Array.from({ length: isGraph(id) ? 9 : 1 }, (_, bar) => {
      const target = shown(goal, id, bar);
      const reached = shown(menu, id, bar);
      const old = has(before, id) ? shown(before, id, bar) : null;
      const same = old !== null && old.toFixed(decimals(id)) === target.toFixed(decimals(id));
      return { id, bar, before: old, target, reached, changed: !same, exact: reached.toFixed(decimals(id)) === target.toFixed(decimals(id)) };
    }));
  }

  return {
    reparts,
    pages,
    keys: pages.flatMap((p) => p.keys),
    start,
    bytes: menu.bytes,
    /** The setup the car really has after these presses. */
    result: { ...to.config, tune: tuneFromBytes(menu.bytes) },
    presses: pages.reduce((n, p) => n + p.keys.length, 0),
  };
}
