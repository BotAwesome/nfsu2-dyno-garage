// Career progress in a profile: completing the career and showing the shops on the map.
// The rules follow Christopher Hack's NFSU2 savegame editor (src/model/career.ts, MIT licence,
// see THIRD-PARTY.md). `npm run game:verify` lets the game itself judge the result.
// The tables (data/career.json) come from the game's career data.
import { SaveError } from './errors.js';

const STAGES = { at: 0x993e, stride: 0x101 };
/** Result lists of a stage: where they start and how many results fit. */
const RESULTS = { races: [0x00, 35], urls: [0x8c, 4], sponsors: [0x9c, 10] };
const DONE = 0xfc; // per stage: finished, then its number
const CURRENT_STAGE = 0xa151;
const EVENT_COUNT = 0xa155;
const EVENTS = { at: 0xa159, size: 8, capacity: 384 };
const SEEN = 4; // byte of an event entry: shown on the map
const STATUS = 6; // byte of an event entry: 1 = won
export const LAST_STAGE = 6; // after the story

// Positions count from the start of the profile's data.
const DATA = 0x24;

const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset + DATA, bytes.byteLength - DATA);

/** The saved entries by hash: hash -> position in the data. */
function savedEvents(v) {
  const count = v.getUint32(EVENT_COUNT, true);
  if (count > EVENTS.capacity) throw new SaveError('save.damaged');
  return new Map(Array.from({ length: count }, (_, i) => [v.getUint32(EVENTS.at + i * EVENTS.size, true), EVENTS.at + i * EVENTS.size]));
}

/** The position of the entry for `hash`, adding an empty one if the career has none yet. */
function entry(v, events, hash) {
  const known = events.get(hash);
  if (known !== undefined) return known;
  if (events.size >= EVENTS.capacity) throw new SaveError('save.damaged');
  const at = EVENTS.at + events.size * EVENTS.size;
  for (let i = 0; i < EVENTS.size; i++) v.setUint8(at + i, 0);
  v.setUint32(at, hash, true);
  events.set(hash, at);
  v.setUint32(EVENT_COUNT, events.size, true);
  return at;
}

const isWon = (v, events, hash) => events.has(hash) && v.getUint8(events.get(hash) + STATUS) === 1;

const results = (v, stage, kind) => {
  const [from, size] = RESULTS[kind];
  return Array.from({ length: size }, (_, i) => v.getUint32(STAGES.at + stage * STAGES.stride + from + i * 4, true)).filter(Boolean).length;
};

/** Whether the career has reached what a shop asks for. */
function shopOpen(v, events, [, , , lock, stage, wants]) {
  if (v.getUint32(CURRENT_STAGE, true) < stage) return false;
  if (lock === 1) return isWon(v, events, wants);
  if (lock >= 2) return results(v, stage, lock === 2 ? 'sponsors' : lock === 3 ? 'races' : 'urls') >= wants;
  return true;
}

/** Shows every shop the career has already earned on the map. Changes `profile` in place. */
export function showShops(profile, career) {
  const v = view(profile);
  const events = savedEvents(v);
  let shown = 0;
  for (const shop of career.shops) {
    const [hash, type, toDiscover] = shop;
    if (type < 1 || type > 5 || !toDiscover || !shopOpen(v, events, shop)) continue;
    const at = entry(v, events, hash);
    if (v.getUint8(at + SEEN) !== 1) shown++;
    v.setUint8(at + SEEN, 1);
  }
  return shown;
}

/** Wins one race: it is shown and won, and enters the result list of its stage. */
function winEvent(v, events, [hash, stage, kind, special]) {
  const at = entry(v, events, hash);
  v.setUint8(at + SEEN, 1);
  v.setUint8(at + STATUS, 1);
  if (kind === 0 || (kind === 3 && special)) return;
  const [from, size] = RESULTS[kind === 1 ? 'urls' : kind === 2 ? 'sponsors' : 'races'];
  // As FUN_00513390: the first empty place, no duplicates, and a full list stays full.
  for (let i = 0; i < size; i++) {
    const slot = STAGES.at + stage * STAGES.stride + from + i * 4;
    const there = v.getUint32(slot, true);
    if (there === hash) break;
    if (!there) {
      v.setUint32(slot, hash, true);
      break;
    }
  }
}

/** Makes a race open again: not won, and off the result lists of its stage. It stays on the map. */
function loseEvent(v, events, [hash, stage]) {
  if (!events.has(hash)) return;
  v.setUint8(events.get(hash) + STATUS, 0);
  for (const [from, size] of Object.values(RESULTS)) {
    const base = STAGES.at + stage * STAGES.stride + from;
    const list = Array.from({ length: size }, (_, i) => v.getUint32(base + i * 4, true));
    if (!list.includes(hash)) continue;
    const rest = list.filter((h) => h !== hash);
    while (rest.length < size) rest.push(0);
    rest.forEach((h, i) => v.setUint32(base + i * 4, h, true));
  }
}

function winPhoto(v, events, hash) {
  const at = entry(v, events, hash);
  v.setUint8(at + SEEN, 2);
  v.setUint8(at + STATUS, 1);
}

/**
 * Wins every race and photo goal and ends every stage, so the career is complete and everything it
 * locks is open. Money, cars and messages are not touched. Changes `profile` in place.
 */
export function completeCareer(profile, career) {
  const v = view(profile);
  const events = savedEvents(v);
  for (const event of career.events) winEvent(v, events, event);
  for (const hash of career.photos) winPhoto(v, events, hash);
  career.stages.forEach((_, stage) => {
    v.setUint8(STAGES.at + stage * STAGES.stride + DONE, 1);
    v.setInt32(STAGES.at + stage * STAGES.stride + DONE + 1, stage, true);
  });
  v.setUint32(CURRENT_STAGE, LAST_STAGE, true);
  showShops(profile, career);
}

const endingOf = (career) => new Set(career.stages.filter(Boolean));

/**
 * Moves the story to stage 0 to `LAST_STAGE` (the story is over): the stages before it end, the event that ends
 * each of them counts as won, those from `stage` on are open again. The other races stay as they are. Changes
 * `profile` in place.
 */
export function setStage(profile, career, stage) {
  if (!Number.isInteger(stage) || stage < 0 || stage > LAST_STAGE) throw new SaveError('save.badValue');
  const v = view(profile);
  const events = savedEvents(v);
  career.stages.forEach((end, s) => {
    v.setUint8(STAGES.at + s * STAGES.stride + DONE, s < stage ? 1 : 0);
    v.setInt32(STAGES.at + s * STAGES.stride + DONE + 1, s, true);
    const event = career.events.find(([hash]) => hash === end);
    if (!event) return;
    if (s < stage) winEvent(v, events, event);
    else loseEvent(v, events, event);
  });
  v.setUint32(CURRENT_STAGE, stage, true);
  showShops(profile, career);
}

/**
 * Wins or reopens races. `which` is a stage number (all its races), a list of race hashes or 'photos' for all the
 * photo goals. The races that end a stage follow `setStage` and are left alone. Changes `profile` in place.
 */
export function setRaces(profile, career, which, won) {
  const v = view(profile);
  const events = savedEvents(v);
  if (which === 'photos') {
    for (const hash of career.photos) {
      if (won) winPhoto(v, events, hash);
      else if (events.has(hash)) v.setUint8(events.get(hash) + STATUS, 0);
    }
  } else {
    const ending = endingOf(career);
    const pick = Array.isArray(which) ? (e) => which.includes(e[0]) : (e) => e[1] === which;
    for (const event of career.events.filter((e) => !ending.has(e[0]) && pick(e))) (won ? winEvent : loseEvent)(v, events, event);
  }
  showShops(profile, career);
}

/** The races of each stage with their state, for the screen: { stage, stages: [{ stage, races: [{ hash, kind, won }] }], photos }. */
export function careerRaces(profile, career) {
  const v = view(profile);
  const events = savedEvents(v);
  const ending = endingOf(career);
  const stages = [];
  for (let stage = 0; stage <= LAST_STAGE; stage++) {
    const races = career.events.filter((e) => e[1] === stage && !ending.has(e[0]) && e[2] !== 0).map(([hash, , kind]) => ({ hash, kind, won: isWon(v, events, hash) }));
    if (races.length) stages.push({ stage, races });
  }
  return { stage: v.getUint32(CURRENT_STAGE, true), stages, photos: { won: career.photos.filter((h) => isWon(v, events, h)).length, total: career.photos.length } };
}

/** { stage, won, races } for the screen. */
export function careerState(profile, career) {
  const v = view(profile);
  const events = savedEvents(v);
  return {
    stage: v.getUint32(CURRENT_STAGE, true),
    won: career.events.filter(([hash]) => isWon(v, events, hash)).length,
    races: career.events.length,
  };
}
