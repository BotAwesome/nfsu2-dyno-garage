// The opened savegame and the car being edited. Nothing here is stored or sent anywhere:
// the file stays in memory until the player saves it.
import { useState } from 'react';
import { changesFor, hasChanges, openCar, switchCarMode } from '../save/garage.js';
import { changeCar, exportSave, openSave } from '../save/savefile.js';
import { SaveError } from '../save/errors.js';

const draftId = (path, key) => `${path}|${key}`;

function download(bytes, fileName) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

export function useGarage(game) {
  const carIds = game.original.cars.map((c) => c.id);
  const [file, setFile] = useState(null); // { save, original, handle, disk, backedUp, profile }
  const [edit, setEdit] = useState(null); // { path, config, car, tunes }
  const [drafts, setDrafts] = useState({});
  const [message, setMessage] = useState(null); // [key, vars]

  const fail = (error) => setMessage(error instanceof SaveError ? [error.key, error.vars] : ['garage.failed', { msg: error.message }]);

  /** Keeps the edits of the current car while the player looks at something else. */
  const stash = () => {
    if (edit) setDrafts((all) => ({ ...all, [draftId(edit.path, edit.car.key)]: edit }));
  };
  const leave = () => {
    stash();
    setEdit(null);
  };

  const open = async (blob, handle) => {
    try {
      const original = new Uint8Array(await blob.arrayBuffer());
      const save = await openSave(original, blob.name, carIds);
      setFile({ save, original, handle: save.type === 'profile' ? handle ?? null : null, disk: original, backedUp: false, profile: 0 });
      setEdit(null);
      setDrafts({});
      setMessage(null);
    } catch (error) {
      fail(error);
    }
  };

  const close = () => {
    setFile(null);
    setEdit(null);
    setDrafts({});
    setMessage(null);
  };

  const selectProfile = (profile) => {
    leave();
    setFile((f) => ({ ...f, profile }));
  };

  const profile = file ? file.save.profiles[file.profile] : null;
  /** A backup from nfsu2.xyz belongs to the unmodified game, a PC profile to the installed one. */
  const datasetName = file?.save.type === 'zip' ? 'original' : 'installed';

  const pick = (car, mode) => {
    stash();
    const kept = drafts[draftId(profile.path, car.key)];
    setEdit(kept ?? { path: profile.path, ...openCar(game, datasetName, car, mode) });
    setMessage(null);
  };

  const revert = () => {
    setDrafts((all) => {
      const next = { ...all };
      delete next[draftId(edit.path, edit.car.key)];
      return next;
    });
    setEdit({ path: edit.path, ...openCar(game, datasetName, edit.car, edit.config.mode) });
  };

  const update = (next) => setEdit((e) => e && { ...e, config: typeof next === 'function' ? next(e.config) : next });
  const switchMode = (mode) => setEdit((e) => e && switchCarMode(e, mode));

  const pending = () => {
    const all = { ...drafts };
    if (edit) all[draftId(edit.path, edit.car.key)] = edit;
    return Object.fromEntries(Object.entries(all).filter(([, e]) => hasChanges(game, e)));
  };

  /** Writes all edited cars into the save and hands the file back: 'download' or 'write'. */
  const store = async (how) => {
    try {
      let save = file.save;
      for (const e of Object.values(pending())) save = changeCar(save, e.path, e.car, changesFor(game, e), carIds);
      const bytes = await exportSave(save);
      const { fileName } = save;
      let { disk, backedUp } = file;
      if (how === 'write') {
        const onDisk = new Uint8Array(await (await file.handle.getFile()).arrayBuffer());
        if (!sameBytes(onDisk, disk)) throw new SaveError('garage.changedOnDisk');
        const writable = await file.handle.createWritable();
        if (!backedUp) download(file.original, `${fileName}.backup`);
        await writable.write(bytes);
        await writable.close();
        disk = bytes;
        backedUp = true;
        setMessage(['garage.written', { file: fileName, backup: `${fileName}.backup` }]);
      } else {
        download(bytes, fileName);
        setMessage([save.type === 'zip' ? 'garage.downloadedZip' : 'garage.downloaded', { file: fileName }]);
      }
      setFile((f) => ({ ...f, save, disk, backedUp }));
      setDrafts({});
      // Reload the edited car from what was written, so the screen shows exactly that.
      if (edit) {
        const car = save.profiles.find((p) => p.path === edit.path).cars.find((c) => c.key === edit.car.key);
        setEdit({ path: edit.path, ...openCar(game, edit.config.dataset, car, edit.config.mode) });
      }
    } catch (error) {
      fail(error);
    }
  };

  return {
    file, profile, edit, datasetName, message, drafts: file ? pending() : {},
    draftKey: (car) => draftId(profile.path, car.key),
    open, close, selectProfile, pick, leave, revert, update, switchMode, store, fail,
  };
}
