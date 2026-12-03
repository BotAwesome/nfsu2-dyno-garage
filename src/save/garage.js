// Link between a car in a savegame and the setup the app works with.
import { buildBase, installedParts, levelsOf, TYPES, UNIQUES } from '../physics/build.js';
import { emptyTune } from '../physics/tuning.js';
import { TUNE_MODES } from './records.js';
import { bytesFromTune, tuneFromBytes } from './tune.js';

const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const uniquesFromFlags = (flags) => Object.fromEntries(UNIQUES.filter((name) => flags[TYPES.indexOf(name)]).map((name) => [name, true]));

/** The setup for one race type of a saved car. */
function setupFor(game, datasetName, car, parts, uniques, mode, tune) {
  return {
    carId: car.carId, dataset: datasetName, mode,
    levels: levelsOf(game[datasetName], parts), parts, uniques, sandbox: false,
    tune: tune ?? emptyTune(),
  };
}

/** Starts editing a saved car. `tunes` keeps one tuning per race type, like the savegame. */
export function openCar(game, datasetName, car, mode = 'circuit') {
  const tunes = Object.fromEntries(TUNE_MODES.map((name, i) => [name, tuneFromBytes(car.tunes[i])]));
  return { car, tunes, config: setupFor(game, datasetName, car, [...car.parts], uniquesFromFlags(car.uniques), mode, tunes[mode]) };
}

/** Switches the race type and keeps what was set for the previous one. */
export function switchCarMode(edit, mode) {
  const tunes = { ...edit.tunes, [edit.config.mode]: edit.config.tune };
  return { ...edit, tunes, config: { ...edit.config, mode, tune: tunes[mode] } };
}

/**
 * What has to be written into the savegame: only the fields that differ from the saved car.
 * Sliders are stored in whole percent. The rating stored with a car is its stock value and stays.
 */
export function changesFor(game, edit) {
  const { car, config } = edit;
  const dataset = game[config.dataset];
  const changes = {};

  const parts = [...(config.parts ?? installedParts(dataset, config.levels))].sort((a, b) => a - b);
  if (!sameList(parts, car.parts)) {
    const model = dataset.cars.find((c) => c.id === car.carId);
    changes.parts = parts;
    changes.levels = buildBase(model, dataset, config.levels, parts).typeLevels.map(Math.fround);
  }

  const flags = [...car.uniques];
  for (const name of UNIQUES) {
    const i = TYPES.indexOf(name);
    if (!!flags[i] !== !!config.uniques[name]) flags[i] = config.uniques[name] ? 1 : 0;
  }
  if (!sameList(flags, car.uniques)) changes.uniques = flags;

  const tunes = { ...edit.tunes, [config.mode]: config.tune };
  const bytes = TUNE_MODES.map((name, i) => {
    const next = bytesFromTune(tunes[name], car.tunes[i]);
    return sameList(next, car.tunes[i]) ? null : next;
  });
  if (bytes.some(Boolean)) changes.tunes = bytes;
  return changes;
}

export const hasChanges = (game, edit) => Object.keys(changesFor(game, edit)).length > 0;
