// The opened savegame and the car being edited. Nothing here is sent anywhere. The file is kept in this
// browser, so a reload loses nothing, until the player closes it; the player's own file changes only on
// saving.
import { useEffect, useRef, useState } from 'react';
import career from '../data/career.json';
import stockCars from '../data/stockcars.json';
import { forget, keep, recall } from '../keep.js';
import { CUSTOM_IDS, BASE_OF, MOD_PARTS } from '../data/custom.js';
import { changesFor, editTunes, hasChanges, openCar, switchCarMode, withTunes, physicsId } from '../save/garage.js';
import { changeCar, changeRaces, deleteProfile, duplicateProfile, changeStage, copyCar, registerCustomCars, registerModParts, resetCar, swapCars, exportSave, finishCareer, openSave, putLook, putStockCar, relinkGarage, removeCar, revealShops, setMoney, unlockParts } from '../save/savefile.js';
import { packSession, unpackSession } from '../save/session.js';
import { SaveError } from '../save/errors.js';
import { download } from './download.js';

registerCustomCars(Object.fromEntries(CUSTOM_IDS.map((id) => [id, { keys: [], base: BASE_OF[id] }])));
registerModParts(MOD_PARTS);

const KEPT = 'savegame';

const draftId = (path, key) => `${path}|${key}`;

const downloadBytes = (bytes, fileName) => download(new Blob([bytes], { type: 'application/octet-stream' }), fileName);

const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** The edit of a car that is still in its slot, moved over to the changed savegame; otherwise null. */
function carryOver(save, edit) {
  const car = save.profiles.find((p) => p.path === edit.path)?.cars.find((c) => c.key === edit.car.key);
  return car && car.hash === edit.car.hash ? { ...edit, car } : null;
}

export function useGarage(game) {
  const carIds = [...game.original.cars.map((c) => c.id), ...CUSTOM_IDS];
  // { save, saved, original, handle, disk, backedUp, profile, dirty }: `saved` is the savegame as
  // opened or last written, `dirty` says that the garage was changed since.
  const [file, setFile] = useState(null);
  const [edit, setEdit] = useState(null); // { path, config, car, tunes }
  const [drafts, setDrafts] = useState({});
  const [message, setMessage] = useState(null); // [key, vars]
  const [restored, setRestored] = useState(false); // the savegame of last time was looked for
  const [reminder, setReminder] = useState(null); // { fileName, fileTime } of a savegame taken up again
  const writes = useRef(Promise.resolve());

  useEffect(() => {
    let alive = true;
    (async () => {
      const record = await recall(KEPT);
      if (!record) return;
      try {
        const found = await unpackSession(record, carIds);
        if (!alive) return;
        // Edits of cars that are not in their slot any more are dropped.
        const edits = Object.entries(found.drafts).map(([id, e]) => [id, carryOver(found.file.save, e)]).filter(([, e]) => e);
        setFile((f) => f ?? found.file);
        setReminder({ fileName: found.file.save.fileName, fileTime: found.file.fileTime });
        setEdit((e) => e ?? (found.edit && carryOver(found.file.save, found.edit)));
        setDrafts(Object.fromEntries(edits));
      } catch {
        await forget(KEPT);
      }
    })().finally(() => { if (alive) setRestored(true); });
    return () => { alive = false; };
  }, []);

  // Puts the savegame away after every change, one write after the other.
  useEffect(() => {
    if (!restored) return undefined;
    const timer = setTimeout(() => {
      writes.current = writes.current
        .then(async () => (file ? keep(KEPT, await packSession({ file, edit, drafts })) : forget(KEPT)))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [restored, file, edit, drafts]);

  const problem = (error) => (error instanceof SaveError ? [error.key, error.vars] : ['garage.failed', { msg: error.message }]);
  const fail = (error) => setMessage(problem(error));

  /** Keeps the edits of the current car while the player looks at something else. */
  const stash = () => {
    if (edit) setDrafts((all) => ({ ...all, [draftId(edit.path, edit.car.key)]: edit }));
  };
  const leave = () => {
    stash();
    setEdit(null);
  };

  /** Answers whether the file could be opened. */
  const open = async (blob, handle) => {
    try {
      const original = new Uint8Array(await blob.arrayBuffer());
      const save = await openSave(original, blob.name, carIds);
      setFile({ save, saved: save, original, handle: save.type === 'profile' ? handle ?? null : null, disk: original, backedUp: false, fileTime: blob.lastModified, profile: 0, dirty: false });
      setEdit(null);
      setDrafts({});
      setMessage(null);
      setReminder(null);
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  };

  const close = () => {
    setReminder(null);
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
      return { key: `save|${slot.key}`, slot, carId: physicsId(slot.car), tunes: editTunes(kept) };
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
   * the changed one; `done` is the message, `open` the key of a car to start tuning afterwards,
   * `changed` the keys of other slots whose car is another one now.
   * Answers null, or the message of what went wrong.
   */
  const act = (run, done, open, changed = []) => {
    try {
      const save = run(file.save, profile.path);
      // The tuning of a car that just left its slot is gone, even if the new one is the same model.
      const survives = (e) => !(e.path === profile.path && (e.car.key === open || changed.includes(e.car.key)));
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
      return null;
    } catch (error) {
      fail(error);
      return problem(error);
    }
  };

  /** Changes the set of profiles of a backup. `run` answers the changed save, `select` the path of the profile to show. */
  const manage = (run, select, done) => {
    try {
      const save = run(file.save);
      const index = Math.max(0, save.profiles.findIndex((p) => p.path === select(save)));
      const edits = {};
      for (const [id, draft] of Object.entries(drafts)) {
        const moved = carryOver(save, draft);
        if (moved) edits[id] = moved;
      }
      setEdit(edit && carryOver(save, edit));
      setDrafts(edits);
      setFile((f) => ({ ...f, save, profile: index, dirty: true }));
      setMessage(done);
      return null;
    } catch (error) {
      fail(error);
      return problem(error);
    }
  };

  const garageActions = {
    addCar: (slot, carId, done) => act((save, path) => putStockCar(save, path, slot, carId, stockCars[carId], carIds), done, slot.key),
    /** Puts a copy of the car of slot `from` into slot `to` and starts tuning the copy. */
    copyCar: (from, to, done) => act((save, path) => copyCar(save, path, from, to, carIds), done, to.key),
    swapCars: (a, b, done) => act((save, path) => swapCars(save, path, a, b, carIds), done, undefined, [a.key, b.key]),
    /** The dealer's car again in the same slot. */
    resetCar: (slot, done) => act((save, path) => resetCar(save, path, slot, stockCars[slot.car.carId], carIds), done, slot.key),
    /** Adds a copy of the shown profile under `name`; answers null or the message of what went wrong. */
    duplicateProfile: (name, done) => manage((save) => duplicateProfile(save, profile.path, name, carIds), (save) => save.profiles.at(-1).path, done),
    deleteProfile: (done) => manage((save) => deleteProfile(save, profile.path), (save) => save.profiles[0].path, done),
    removeCar: (slot, done) => act((save, path) => removeCar(save, path, slot, carIds), done),
    unlock: (slots, done) => act((save, path) => unlockParts(save, path, slots, carIds), done),
    setMoney: (money, done) => act((save, path) => setMoney(save, path, money, carIds), done),
    showShops: (done) => act((save, path) => revealShops(save, path, career, carIds), done),
    setStage: (stage, done) => act((save, path) => changeStage(save, path, career, stage, carIds), done),
    setRaces: (which, won, done) => act((save, path) => changeRaces(save, path, career, which, won, carIds), done),
    finishCareer: (done) => act((save, path) => finishCareer(save, path, career, carIds), done),
    relink: (done) => act((save, path) => relinkGarage(save, path, carIds), done),
    /** Writes a planned car: onto a saved car, or as a new car into a free slot ({ group, slot, carId }). */
    putLook: (target, keys, options, done) => {
      const added = !target.key;
      const to = added ? { ...target, stock: stockCars[target.carId] } : target;
      return act((save, path) => putLook(save, path, to, keys, options, carIds), done, added ? `${target.group}:${target.slot}` : undefined);
    },
  };

  /** Forgets everything changed since the savegame was opened or last written. */
  const discard = () => {
    setFile((f) => ({ ...f, save: f.saved, dirty: false, profile: Math.min(f.profile, f.saved.profiles.length - 1) }));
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
        // After a reload the browser asks again before the file may be written.
        const access = await file.handle.requestPermission?.({ mode: 'readwrite' });
        if (access && access !== 'granted') throw new SaveError('garage.noAccess');
        const onDisk = new Uint8Array(await (await file.handle.getFile()).arrayBuffer());
        if (!sameBytes(onDisk, disk)) throw new SaveError('garage.changedOnDisk');
        const writable = await file.handle.createWritable();
        if (!backedUp) downloadBytes(file.original, `${fileName}.backup`);
        await writable.write(bytes);
        await writable.close();
        disk = bytes;
        backedUp = true;
        setMessage(['garage.written', { file: fileName, backup: `${fileName}.backup` }]);
      } else {
        downloadBytes(bytes, fileName);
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
    reminder, dismissReminder: () => setReminder(null), open, close, selectProfile, pick, leave, revert, update, switchMode, setTunes, carTunes, discard, store, fail,
    ...garageActions,
  };
}
