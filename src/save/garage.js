// Link between a car in a savegame and the setup the app works with.
import { buildBase, installedParts, levelsOf, TYPES, UNIQUES } from '../physics/build.js';
import { emptyTune } from '../physics/tuning.js';
import { TUNE_MODES } from './records.js';
import { bytesFromTune, tuneFromBytes } from './tune.js';

const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const uniquesFromFlags = (flags) => Object.fromEntries(UNIQUES.filter((name) => flags[TYPES.indexOf(name)]).map((name) => [name, true]));

/** A custom car of nfsu2.xyz drives, and is tuned, as the car it is built on. */
export const physicsId = (car) => car.custom?.base ?? car.carId;

/** The setup for one race type of a saved car. */
function setupFor(game, datasetName, car, parts, uniques, mode, tune) {
  return {
    carId: physicsId(car), dataset: datasetName, mode,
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

/** The tuning of every race type as it is edited right now. */
export const editTunes = (edit) => ({ ...edit.tunes, [edit.config.mode]: edit.config.tune });

/** Replaces the tuning of every race type at once. */
export const withTunes = (edit, tunes) => ({ ...edit, tunes, config: { ...edit.config, tune: tunes[edit.config.mode] } });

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
    const model = dataset.cars.find((c) => c.id === physicsId(car));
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

const sameSetup = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The edited car as it is saved ("from") and as it will be ("to"), each with the stored slider
 * positions of the race type. Null while nothing differs for this race type.
 */
export function compareSetups(game, datasetName, edit) {
  const mode = edit.config.mode;
  const saved = openCar(game, datasetName, edit.car, mode).config;
  const from = { config: saved, bytes: [...edit.car.tunes[TUNE_MODES.indexOf(mode)]] };
  const to = { config: edit.config, bytes: bytesFromTune(edit.config.tune, from.bytes) };
  const keys = ['parts', 'uniques'];
  const same = sameSetup(from.bytes, to.bytes) && keys.every((key) => sameSetup(from.config[key], to.config[key]));
  return same ? null : { from, to };
}

/** The same for a setup made without a savegame: from the sliders on default. */
export function compareWithDefault(config) {
  const from = { config: { ...config, tune: emptyTune() }, bytes: bytesFromTune(emptyTune()) };
  const to = { config, bytes: bytesFromTune(config.tune) };
  return sameSetup(from.bytes, to.bytes) ? null : { from, to };
}
