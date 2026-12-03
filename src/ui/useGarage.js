// The opened savegame and the car being edited. Nothing here is stored or sent anywhere:
// the file stays in memory until the player saves it.
import { useState } from 'react';
import career from '../data/career.json';
import stockCars from '../data/stockcars.json';
import { changesFor, editTunes, hasChanges, openCar, switchCarMode, withTunes } from '../save/garage.js';
import { changeCar, exportSave, finishCareer, openSave, putStockCar, relinkGarage, removeCar, revealShops, setMoney, unlockParts } from '../save/savefile.js';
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

/** The edit of a car that is still in its slot, moved over to the changed savegame; otherwise null. */
function carryOver(save, edit) {
  const car = save.profiles.find((p) => p.path === edit.path)?.cars.find((c) => c.key === edit.car.key);
  return car && car.hash === edit.car.hash ? { ...edit, car } : null;
}

export function useGarage(game) {
  const carIds = game.original.cars.map((c) => c.id);
  // { save, saved, original, handle, disk, backedUp, profile, dirty }: `saved` is the savegame as
  // opened or last written, `dirty` says that the garage was changed since.
  const [file, setFile] = useState(null);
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
      setFile({ save, saved: save, original, handle: save.type === 'profile' ? handle ?? null : null, disk: original, backedUp: false, profile: 0, dirty: false });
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

  /** The other cars of the savegame with their tunings, as edited so far. */
  const carTunes = () => (profile?.slots ?? [])
    .filter((slot) => slot.car && carIds.includes(slot.car.carId) && !(edit?.path === profile.path && edit.car.key === slot.key))
    .map((slot) => {
      const kept = drafts[draftId(profile.path, slot.key)] ?? openCar(game, datasetName, slot.car);
      return { key: `save|${slot.key}`, slot, carId: slot.car.carId, tunes: editTunes(kept) };
    });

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
  const setTunes = (tunes) => setEdit((e) => e && withTunes(e, tunes));

  /**
   * Changes the garage or the career right away (in memory). `run` gets the savegame and answers
   * the changed one; `done` is the message, `open` the key of a car to start tuning afterwards.
   */
  const act = (run, done, open) => {
    try {
      const save = run(file.save, profile.path);
      // The tuning of a car that just left its slot is gone, even if the new one is the same model.
      const survives = (e) => !(e.path === profile.path && e.car.key === open);
      const current = edit && survives(edit) ? carryOver(save, edit) : null;
      const kept = {};
      for (const [id, draft] of Object.entries(drafts)) {
        const moved = survives(draft) && carryOver(save, draft);
        if (moved) kept[id] = moved;
      }
      const added = open && save.profiles[file.profile].cars.find((c) => c.key === open);
      if (added) {
        if (current) kept[draftId(current.path, current.car.key)] = current;
        setEdit({ path: profile.path, ...openCar(game, datasetName, added) });
      } else {
        setEdit(current);
      }
      setDrafts(kept);
      setFile((f) => ({ ...f, save, dirty: true }));
      setMessage(done);
    } catch (error) {
      fail(error);
    }
  };

  const garageActions = {
    addCar: (slot, carId, done) => act((save, path) => putStockCar(save, path, slot, carId, stockCars[carId], carIds), done, slot.key),
    removeCar: (slot, done) => act((save, path) => removeCar(save, path, slot, carIds), done),
    unlock: (slots, done) => act((save, path) => unlockParts(save, path, slots, carIds), done),
    setMoney: (money, done) => act((save, path) => setMoney(save, path, money, carIds), done),
    showShops: (done) => act((save, path) => revealShops(save, path, career, carIds), done),
    finishCareer: (done) => act((save, path) => finishCareer(save, path, career, carIds), done),
    relink: (done) => act((save, path) => relinkGarage(save, path, carIds), done),
  };

  /** Forgets everything changed since the savegame was opened or last written. */
  const discard = () => {
    setFile((f) => ({ ...f, save: f.saved, dirty: false }));
    setEdit(null);
    setDrafts({});
    setMessage(['garage.discarded']);
  };

  const pending = () => {
    const all = { ...drafts };
    if (edit) all[draftId(edit.path, edit.car.key)] = edit;
    return Object.fromEntries(Object.entries(all).filter(([, e]) => hasChanges(game, e)));
  };

  /** Writes all changes into the save and hands the file back: 'download' or 'write'. */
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
      setFile((f) => ({ ...f, save, saved: save, disk, backedUp, dirty: false }));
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

  const changes = file ? pending() : {};

  return {
    file, profile, edit, datasetName, message, drafts: changes, career,
    unsaved: !!file && (file.dirty || Object.keys(changes).length > 0),
    draftKey: (car) => draftId(profile.path, car.key),
    open, close, selectProfile, pick, leave, revert, update, switchMode, setTunes, carTunes, discard, store, fail,
    ...garageActions,
  };
}
