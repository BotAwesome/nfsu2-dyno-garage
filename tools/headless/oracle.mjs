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

export function runGame(requests) {
  if (!hasSnapshot()) throw new Error('No snapshot yet: start the game, then run "npm run game:snapshot".');
  const hex = (bytes) => (bytes ? bytes.map((b) => b.toString(16).padStart(2, '0')).join('') : '-');
  const bits = (uniques) => (uniques ?? []).reduce((sum, flag, i) => sum | (flag ? 1 << i : 0), 0);
  const input = requests.map((r) => `run ${r.type} ${r.mode ?? 0} ${bits(r.uniques)} ${hex(r.sliders)} ${[...(r.parts ?? [])].join(' ')}`).join('\n') + '\nquit\n';
  const run = spawnSync(EXE, [SNAPSHOT], { input, encoding: 'utf8', maxBuffer: 1 << 28 });
  const lines = (run.stdout ?? '').split('\n').filter((line) => line.startsWith('{'));
  if (run.status !== 0 || lines.length !== requests.length + 1) throw new Error(`headless dyno failed (${run.status}): ${run.stderr}`);
  const { cars } = JSON.parse(lines[0]);
  return lines.slice(1).map((line) => {
    const { object, ...result } = JSON.parse(line);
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
