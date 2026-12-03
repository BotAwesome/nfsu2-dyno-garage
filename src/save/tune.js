// The game stores a tuning set as 41 bytes: sliders 0..22, nine ECU bars, nine turbo bars.
// 100 is the middle, one step is one percent of the slider's range.
import { emptyTune, SINGLE_IDS, GEAR_IDS } from '../physics/tuning.js';

const ECU_AT = 23;
const TURBO_AT = 32;
const SINGLES = [...SINGLE_IDS, ...GEAR_IDS];

const fraction = (byte) => (Math.min(200, Math.max(0, byte)) - 100) / 100;
const toByte = (frac) => Math.min(200, Math.max(0, Math.round((frac ?? 0) * 100) + 100));

export function tuneFromBytes(bytes) {
  const tune = emptyTune();
  for (const id of SINGLES) if (bytes[id] !== 100) tune.s[id] = fraction(bytes[id]);
  tune.ecu = tune.ecu.map((_, i) => fraction(bytes[ECU_AT + i]));
  tune.turbo = tune.turbo.map((_, i) => fraction(bytes[TURBO_AT + i]));
  return tune;
}

/** Positions the app does not edit keep the byte of `previous`. */
export function bytesFromTune(tune, previous = new Array(41).fill(100)) {
  const bytes = [...previous];
  for (const id of SINGLES) bytes[id] = toByte(tune.s[id]);
  tune.ecu.forEach((frac, i) => { bytes[ECU_AT + i] = toByte(frac); });
  tune.turbo.forEach((frac, i) => { bytes[TURBO_AT + i] = toByte(frac); });
  return bytes;
}
