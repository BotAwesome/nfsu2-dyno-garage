// The base values of every car as it leaves the dealer, calculated like the game does.
import { buildBase, DRIVE_NAMES, driveType } from './physics/build.js';
import { dynoSummary, gameDynoTest } from './physics/dyno.js';
import { gameResults } from './physics/results.js';

const cache = new WeakMap();

function facts(game, dataset, car) {
  const R = buildBase(car, dataset, new Array(10).fill(0));
  const { kw, nm } = dynoSummary(R);
  const results = gameResults(R, dataset.bars);
  return {
    kw, nm,
    kg: car.mass * 1000,
    drive: DRIVE_NAMES[driveType(car.trans.split)],
    t60: gameDynoTest(R, game.exe).t60,
    vmax: results.topSpeed * 3.6,
    accel: results.accelBar, top: results.topBar, handling: results.handlingBar,
  };
}

/** Map car id -> base values for the cars of one dataset ('original' or 'installed'). */
export function stockFacts(game, datasetName) {
  const dataset = game[datasetName];
  if (!cache.has(dataset)) cache.set(dataset, new Map(dataset.cars.map((car) => [car.id, facts(game, dataset, car)])));
  return cache.get(dataset);
}

/** Ways to order the car list: the higher (for mass: the lower) value first. */
export const ORDERS = {
  name: null,
  power: (a, b) => b.kw - a.kw,
  accel: (a, b) => b.accel - a.accel,
  top: (a, b) => b.vmax - a.vmax,
  handling: (a, b) => b.handling - a.handling,
  mass: (a, b) => a.kg - b.kg,
};
