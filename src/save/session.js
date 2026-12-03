// The opened savegame as plain bytes, so it can be put away and taken up again after a reload.
import { exportSave, openSave } from './savefile.js';

const packed = new WeakMap();
const bytesOf = (save) => {
  if (!packed.has(save)) packed.set(save, exportSave(save));
  return packed.get(save);
};

/** `file` is the state of useGarage: { save, saved, original, handle, disk, backedUp, profile, dirty }. */
export async function packSession({ file, edit, drafts }) {
  const { save, saved, original, handle, disk, backedUp, profile, dirty, fileTime } = file;
  return {
    version: 1, fileName: save.fileName, fileTime, original, handle, disk, backedUp, profile, dirty, edit, drafts,
    current: await bytesOf(save),
    saved: saved === save ? null : await bytesOf(saved),
  };
}

/** Reads such a record again: { file, edit, drafts }. Throws if it no longer opens. */
export async function unpackSession(record, carIds) {
  if (record?.version !== 1) throw new Error('unknown record');
  const { fileName, fileTime, original, handle, disk, backedUp, profile, dirty } = record;
  const save = await openSave(record.current, fileName, carIds);
  const saved = record.saved ? await openSave(record.saved, fileName, carIds) : save;
  packed.set(save, Promise.resolve(record.current));
  if (record.saved) packed.set(saved, Promise.resolve(record.saved));
  return {
    file: { save, saved, original, handle, disk, backedUp, fileTime, profile: save.profiles[profile] ? profile : 0, dirty },
    edit: record.edit ?? null,
    drafts: record.drafts ?? {},
  };
}
