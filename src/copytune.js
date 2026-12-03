// The tuning of one car taken over by another. What is copied are the positions of the sliders and
// of the ECU and turbo bars, as the game stores them; on another car they give other values.
import { MODES } from './physics/model.js';
import { emptyTune, GEAR_IDS, prepare } from './physics/tuning.js';

export const hasTune = (tune) => Object.values(tune.s).some(Boolean) || tune.ecu.some(Boolean) || tune.turbo.some(Boolean);

/** The race types a source has a tuning of its own for. */
export const tunedModes = (tunes) => MODES.filter((mode) => tunes[mode] && hasTune(tunes[mode]));

/** The part of `tune` that the car of `config` has a control for, and how many settings it lacks. */
export function fitTune(game, config, tune) {
  const prep = prepare(game, config);
  const fitted = emptyTune();
  let skipped = 0;
  for (const [key, value] of Object.entries(tune.s)) {
    if (!value) continue;
    const id = Number(key);
    const fits = GEAR_IDS.includes(id) ? prep.rules[id] && id - GEAR_IDS[0] < prep.gearCount : prep.singles[id];
    if (fits) fitted.s[id] = value;
    else skipped += 1;
  }
  for (const kind of ['ecu', 'turbo']) {
    if (!tune[kind].some(Boolean)) continue;
    if (prep.curves[kind]) fitted[kind] = [...tune[kind]];
    else skipped += 1;
  }
  return { tune: fitted, skipped };
}

/**
 * The tunings the target gets from `source` for the race types in `modes`; a race type the source
 * has nothing for keeps what the target has in `mine`.
 */
export function copyTunes(game, target, mine, source, modes) {
  const tunes = { ...mine };
  let skipped = 0;
  const taken = modes.filter((mode) => tunedModes(source).includes(mode));
  for (const mode of taken) {
    const fitted = fitTune(game, { ...target, mode }, source[mode]);
    tunes[mode] = fitted.tune;
    // The same missing part shows in every race type: count it once.
    skipped = Math.max(skipped, fitted.skipped);
  }
  return { tunes, taken, skipped };
}

/** Every car tuned without a savegame, from the setups filed per car and race type. */
export function freeSources(setups) {
  const cars = new Map();
  for (const setup of Object.values(setups)) {
    if (!hasTune(setup.tune)) continue;
    const entry = cars.get(setup.carId) ?? { key: `free|${setup.carId}`, carId: setup.carId, tunes: {} };
    entry.tunes[setup.mode] = setup.tune;
    cars.set(setup.carId, entry);
  }
  return [...cars.values()];
}
