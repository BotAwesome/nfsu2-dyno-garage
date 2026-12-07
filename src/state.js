// Setup state, validation of imported data and localStorage (per car and race type).
import { browserLanguage, LANGUAGES, UNITS } from './i18n/index.js';
import { UNIQUES } from './physics/build.js';
import { MODES } from './physics/model.js';
import { PART_COUNT } from './save/records.js';
import { emptyTune } from './physics/tuning.js';

const STORE = 'nfsu2-dyno-v1';
const PREFS = 'nfsu2-dyno-prefs-v1';

export const setupKey = (config) => `${config.carId}|${config.mode}`;

export const defaultConfig = (carId = 'SKYLINE') => ({
  carId, dataset: 'original', mode: 'circuit', levels: new Array(10).fill(0), uniques: {}, sandbox: false, tune: emptyTune(),
});

/** Error with a translation key, so the UI can show it in the current language. */
export class SetupError extends Error {
  constructor(key, vars) {
    super(key);
    this.key = key;
    this.vars = vars;
  }
}

const fraction = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);

/** Takes only known fields with valid values from foreign JSON data. */
export function sanitizeConfig(game, raw) {
  if (!raw || typeof raw !== 'object') throw new SetupError('error.noData');
  const dataset = raw.dataset === 'installed' ? 'installed' : 'original';
  const car = game[dataset].cars.find((c) => c.id === raw.carId);
  if (!car) throw new SetupError('error.unknownCar', { car: String(raw.carId).slice(0, 20) });
  const config = defaultConfig(car.id);
  config.dataset = dataset;
  config.mode = MODES.includes(raw.mode) ? raw.mode : 'circuit';
  config.levels = config.levels.map((_, i) => Math.max(0, Math.min(3, Math.trunc(Number(raw.levels?.[i]) || 0))));
  if (Array.isArray(raw.parts)) {
    config.parts = [...new Set(raw.parts.filter((id) => Number.isInteger(id) && id >= 0 && id < PART_COUNT))].sort((a, b) => a - b);
  }
  for (const key of UNIQUES) if (raw.uniques?.[key] === true) config.uniques[key] = true;
  config.sandbox = raw.sandbox === true;
  for (let id = 0; id <= 22; id++) {
    const v = fraction(raw.tune?.s?.[id]);
    if (v) config.tune.s[id] = v;
  }
  config.tune.ecu = config.tune.ecu.map((_, i) => fraction(raw.tune?.ecu?.[i]));
  config.tune.turbo = config.tune.turbo.map((_, i) => fraction(raw.tune?.turbo?.[i]));
  return config;
}

export const isStock = (config) =>
  !config.sandbox &&
  (config.parts ? !config.parts.length : config.levels.every((l) => !l)) &&
  !Object.values(config.uniques).some(Boolean) &&
  !Object.values(config.tune.s).some(Boolean) &&
  !config.tune.ecu.some(Boolean) &&
  !config.tune.turbo.some(Boolean);

/** Reads setups from arbitrary data; invalid entries are skipped. */
export function sanitizeSetups(game, raw) {
  const setups = {};
  for (const entry of Object.values(raw && typeof raw === 'object' ? raw : {})) {
    try {
      const config = sanitizeConfig(game, entry);
      setups[setupKey(config)] = config;
    } catch {
      // The entry does not match the game data and is left out.
    }
  }
  return setups;
}

/** On the first visit the car is fully upgraded, so every control works right away. */
const firstVisit = () => ({ ...defaultConfig(), levels: new Array(10).fill(3) });

export function loadStore(game) {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    if (!raw) return { current: firstVisit(), setups: {} };
    const setups = sanitizeSetups(game, raw.setups);
    return { current: raw.current ? sanitizeConfig(game, raw.current) : firstVisit(), setups };
  } catch {
    return { current: firstVisit(), setups: {} };
  }
}

export function sanitizePrefs(raw, preferred) {
  const known = LANGUAGES.some((l) => l.code === raw?.lang);
  // Until the player picks a language, the browser's counts. Older versions stored "en" unasked.
  const chosen = known && (raw.chosen === true || (raw.chosen === undefined && raw.lang !== 'en'));
  return {
    lang: chosen ? raw.lang : browserLanguage(preferred),
    chosen,
    units: raw?.units in UNITS ? raw.units : 'metric',
    view: raw?.view === 'expert' ? 'expert' : 'simple',
    // null until the player says which game they edit.
    version: raw?.version === 'original' || raw?.version === 'revived' ? raw.version : null,
  };
}

export function loadPrefs() {
  try {
    return sanitizePrefs(JSON.parse(localStorage.getItem(PREFS) ?? 'null'));
  } catch {
    return sanitizePrefs(null);
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const saveStore = (store) => write(STORE, store);
export const savePrefs = (prefs) => write(PREFS, prefs);

/** Files the setup under car+race type; a pure stock state takes no entry. */
export function withSetup(setups, config) {
  const next = { ...setups };
  if (isStock(config)) delete next[setupKey(config)];
  else next[setupKey(config)] = config;
  return next;
}
