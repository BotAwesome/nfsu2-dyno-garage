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

/**
 * Wins every race and photo goal and ends every stage, so the career is complete and everything it
 * locks is open. Money, cars and messages are not touched. Changes `profile` in place.
 */
export function completeCareer(profile, career) {
  const v = view(profile);
  const events = savedEvents(v);
  for (const [hash, stage, kind, special] of career.events) {
    const at = entry(v, events, hash);
    v.setUint8(at + SEEN, 1);
    v.setUint8(at + STATUS, 1);
    if (kind === 0 || (kind === 3 && special)) continue;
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
  for (const hash of career.photos) {
    const at = entry(v, events, hash);
    v.setUint8(at + SEEN, 2);
    v.setUint8(at + STATUS, 1);
  }
  career.stages.forEach((_, stage) => {
    v.setUint8(STAGES.at + stage * STAGES.stride + DONE, 1);
    v.setInt32(STAGES.at + stage * STAGES.stride + DONE + 1, stage, true);
  });
  v.setUint32(CURRENT_STAGE, LAST_STAGE, true);
  showShops(profile, career);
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
