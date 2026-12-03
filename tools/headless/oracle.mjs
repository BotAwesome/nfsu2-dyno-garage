// Asks the game itself: runs the original dyno code on a memory snapshot, no game window.
// Library: runGame([{ type, parts, mode }]) -> results. CLI: node oracle.mjs COROLLA [0,0,0,3,3,0,0,3,0,0]
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { installedParts } from '../../src/physics/build.js';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const EXE = here('./bin/dyno.exe');
const SNAPSHOT = here('./data/speed2.snapshot');
export const data = JSON.parse(readFileSync(here('../../src/data/game.json'), 'utf8'));

export const hasSnapshot = () => existsSync(EXE) && existsSync(SNAPSHOT);

/** Offsets inside the car object the game fills (bytes / 4). */
const field = (object, byte, n) => (n ? object.slice(byte / 4, byte / 4 + n) : object[byte / 4]);

const hex = (bytes) => (bytes ? bytes.map((b) => b.toString(16).padStart(2, '0')).join('') : '-');
const bits = (uniques) => (uniques ?? []).reduce((sum, flag, i) => sum | (flag ? 1 << i : 0), 0);

/** One process for all requests: a line of input per request, a line of JSON per answer. */
function ask(lines) {
  if (!hasSnapshot()) throw new Error('No snapshot yet: start the game, then run "npm run game:snapshot".');
  const input = [...lines, 'quit', ''].join(String.fromCharCode(10));
  const run = spawnSync(EXE, [SNAPSHOT], { input, encoding: 'utf8', maxBuffer: 1 << 28 });
  const out = (run.stdout ?? '').split(/\r?\n/).filter((line) => line.startsWith('{'));
  if (run.status !== 0 || out.length !== lines.length + 1) throw new Error(`headless dyno failed (${run.status}): ${run.stderr}`);
  const { cars } = JSON.parse(out[0]);
  return { cars, results: out.slice(1).map((line) => JSON.parse(line)) };
}

export function runGame(requests) {
  const { cars, results } = ask(requests.map((r) => `run ${r.type} ${r.mode ?? 0} ${bits(r.uniques)} ${hex(r.sliders)} ${[...(r.parts ?? [])].join(' ')}`));
  return results.map(({ object, ...result }) => {
    if (result.error) return { ...result, name: cars[result.type] };
    return {
      ...result,
      name: cars[result.type],
      topSpeedKmh: result.topSpeed * 3.6,
      mass: field(object, 0x140),
      rpm: field(object, 0x220, 3),
      torque: field(object, 0x230, 9),
      gears: field(object, 0x208, 6),
      object,
    };
  });
}

/**
 * Plays button presses in the Performance Tuning menu. A press is { id, bar, key } with key
 * 'L' (less), 'R' (more) or 'Z' ("Reset to default"). Answers the stored positions afterwards
 * and, per slider, the value on screen and its limits.
 */
export function runMenu(requests) {
  const keys = (presses) => (presses?.length ? presses.map((p) => `${p.id}.${p.bar ?? 0}.${p.key}`).join(',') : '-');
  const { results } = ask(requests.map((r) => `menu ${r.type} ${r.mode ?? 0} ${bits(r.uniques)} ${hex(r.sliders)} ${keys(r.presses)} ${[...(r.parts ?? [])].join(' ')}`));
  return results.map((result) => {
    if (result.error) return result;
    return {
      bytes: result.bytes.match(/../g).map((pair) => parseInt(pair, 16)),
      curves: result.curves,
      shown: result.shown.map(([id, bar, value, low, high, scaleLow, scaleHigh]) => ({ id, bar, value, low, high, scaleLow, scaleHigh })),
    };
  });
}

/** Stock cars as the dealer makes them: for each index of the stock list the record of a savegame. */
export function runNewCars(requests) {
  const { cars, results } = ask(requests.map((r) => `newcar ${r.index} ${r.handle.toString(16)}`));
  return results.map((r) => (r.error ? r : { index: r.index, count: r.count, name: cars[r.index], record: Uint8Array.from(r.record.match(/../g), (pair) => parseInt(pair, 16)) }));
}

/** The game loads the cars of a savegame (39230 bytes, in a file) and writes them again. */
export function runLoadCars(paths) {
  return ask(paths.map((path) => `cars ${path}`)).results;
}

/** The game loads cars and career of savegames (their data, in files) and answers what is open. */
export function runCareer(paths) {
  return ask(paths.map((path) => `career ${path}`)).results;
}

/** Writes the cars of the running game, as a savegame holds them, into a file. */
export function runDumpCars(path) {
  const [result] = ask([`dumpcars ${path}`]).results;
  if (result.error) throw new Error(result.error);
}

export function request(carId, levels = new Array(10).fill(0), mode = 0) {
  const car = data.installed.cars.find((c) => c.id === carId);
  if (!car) throw new Error(`unknown car ${carId}`);
  return { type: car.index, mode, parts: installedParts(data.installed, levels) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [carId = 'COROLLA', levels] = process.argv.slice(2);
  const { object, ...result } = runGame([request(carId, levels ? JSON.parse(levels) : undefined)])[0];
  console.log(JSON.stringify(result, null, 2));
}
