// What the player drops in: a single profile file (PC) or a backup ZIP (nfsu2.xyz).
import { checkProfile, isGarageFile, isProfile, PROFILE_SIZE, profileName, readCars, readGarageCars, SaveError, writeCar, writeGarageCar } from './profile.js';
import { isZip, readZip, unpack, writeZip } from './zip.js';

const MAX_UPLOAD = 64 * 1024 * 1024;

function describe(path, bytes, garage, carIds) {
  checkProfile(bytes);
  return {
    path, bytes, garage, changed: false, garageChanged: false,
    name: profileName(bytes) || path.split('/').pop(),
    cars: [...readCars(bytes, carIds), ...(garage ? readGarageCars(garage.bytes, carIds) : [])],
  };
}

export async function openSave(bytes, fileName, carIds) {
  if (bytes.length > MAX_UPLOAD) throw new SaveError('save.tooLarge');
  if (isProfile(bytes)) return { type: 'profile', fileName, entries: null, profiles: [describe(fileName, bytes, null, carIds)] };
  if (!isZip(bytes)) throw new SaveError('save.notProfile');
  const entries = readZip(bytes);
  const profiles = [];
  for (const entry of entries) {
    // Profiles sit in the folder of the same name; other files of the backup are left alone.
    if (entry.size !== PROFILE_SIZE) continue;
    const content = await unpack(entry);
    if (!isProfile(content)) continue;
    const folder = entry.name.slice(0, entry.name.lastIndexOf('/') + 1);
    const extra = entries.find((e) => e.name === `${folder}GARAGE.DAT`);
    const garageBytes = extra ? await unpack(extra) : null;
    profiles.push(describe(entry.name, content, garageBytes && isGarageFile(garageBytes) ? { path: extra.name, bytes: garageBytes } : null, carIds));
  }
  if (!profiles.length) throw new SaveError('save.noProfile');
  return { type: 'zip', fileName, entries, profiles };
}

/** Writes changes of one car and returns the updated save; the opened one stays as it was. */
export function changeCar(save, path, car, changes, carIds) {
  const profiles = save.profiles.map((p) => {
    if (p.path !== path) return p;
    const extra = car.group === 'extra';
    if (extra && !p.garage) throw new SaveError('save.noCar');
    const bytes = extra ? p.bytes : writeCar(p.bytes, car, changes);
    const garage = extra ? { ...p.garage, bytes: writeGarageCar(p.garage.bytes, car, changes) } : p.garage;
    return { ...describe(p.path, bytes, garage, carIds), changed: p.changed || !extra, garageChanged: p.garageChanged || extra };
  });
  return { ...save, profiles };
}

/** The file to hand back to the player, in the same format as the one opened. */
export async function exportSave(save) {
  if (save.type === 'profile') return save.profiles[0].bytes;
  const replaced = new Map();
  for (const p of save.profiles) {
    if (p.changed) replaced.set(p.path, p.bytes);
    if (p.garageChanged) replaced.set(p.garage.path, p.garage.bytes);
  }
  return writeZip(save.entries, replaced);
}
