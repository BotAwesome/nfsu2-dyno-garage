// Languages and units. To add a language: create a file with the keys of en.js and register it below.
import de from './de.js';
import en from './en.js';
import es from './es.js';
import fr from './fr.js';
import it from './it.js';
import pl from './pl.js';
import ptBR from './pt-BR.js';
import ru from './ru.js';

export const LANGUAGES = [
  { code: 'en', name: 'English', locale: 'en-US', messages: en },
  { code: 'de', name: 'Deutsch', locale: 'de-DE', messages: de },
  { code: 'es', name: 'Español', locale: 'es-ES', messages: es },
  { code: 'fr', name: 'Français', locale: 'fr-FR', messages: fr },
  { code: 'it', name: 'Italiano', locale: 'it-IT', messages: it },
  { code: 'pl', name: 'Polski', locale: 'pl-PL', messages: pl },
  { code: 'pt-BR', name: 'Português (Brasil)', locale: 'pt-BR', messages: ptBR },
  { code: 'ru', name: 'Русский', locale: 'ru-RU', messages: ru },
];

const primary = (tag) => String(tag).toLowerCase().split('-')[0];

/** The first of the browser's preferred languages that the app speaks, otherwise English. */
export function browserLanguage(preferred = globalThis.navigator?.languages ?? []) {
  for (const tag of preferred) {
    const found = LANGUAGES.find((l) => primary(l.code) === primary(tag));
    if (found) return found.code;
  }
  return LANGUAGES[0].code;
}

/** Factors from km/h, kW and Nm. "metric" is what the game shows in metric mode. */
export const UNITS = {
  metric: { speed: [1, 'km/h'], power: [1, 'kW'], torque: [1, 'Nm'] },
  ps: { speed: [1, 'km/h'], power: [1.35962, 'PS'], torque: [1, 'Nm'] },
  imperial: { speed: [0.621371192, 'mph'], power: [1.3410818576812744, 'hp'], torque: [0.737562149, 'lb-ft'] },
};

export function createI18n(code, unitSystem) {
  const language = LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
  const units = UNITS[unitSystem] ?? UNITS.metric;
  const formatters = new Map();

  const t = (key, vars) => {
    const text = language.messages[key] ?? en[key] ?? key;
    return vars ? text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match)) : text;
  };

  const num = (value, digits = 2) => {
    if (value === null || value === undefined || !Number.isFinite(value)) return '–';
    if (!formatters.has(digits)) {
      formatters.set(digits, new Intl.NumberFormat(language.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }));
    }
    return formatters.get(digits).format(value);
  };

  const signed = (value, digits = 2) =>
    Number.isFinite(value) ? `${value > 0 ? '+' : value < 0 ? '−' : '±'}${num(Math.abs(value), digits)}` : '–';

  const measure = (kind) => {
    const [factor, unit] = units[kind];
    const format = (base, digits = 0) => `${num(base === null || base === undefined ? base : base * factor, digits)} ${unit}`;
    format.unit = unit;
    format.value = (base) => base * factor;
    return format;
  };

  return { lang: language.code, t, num, signed, speed: measure('speed'), power: measure('power'), torque: measure('torque') };
}
