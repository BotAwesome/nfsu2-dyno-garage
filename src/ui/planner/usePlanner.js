// The planner's state: which car is planned, its part keys with undo, saved plans and the game folder.
// Plans are kept in this browser as the slots that differ from the dealer's car.
import { useEffect, useMemo, useState } from 'react';
import planners from '../../data/planner.json';
import stock from '../../data/stockcars.json';
import { applyDesign, intoSlot, readDesign, writeDesign } from '../../planner/design.js';
import { forgetFolder, fromFiles, fromHandle, granted, recallFolder, rememberFolder } from '../../planner/game/files.js';
import { openPlanner, SLOT_COUNT, transfer } from '../../planner/model.js';
import { cleanSettings, randomLook } from '../../planner/random.js';

const STORE = 'nfsu2-planner';
export const CAR_IDS = Object.keys(planners.cars);

const diffOf = (keys, base) => Object.fromEntries(keys.flatMap((k, i) => (k === base[i] ? [] : [[i, k]])));
const withDiff = (base, diff) => base.map((k, i) => diff?.[i] ?? k);

/** Only what can be a plan gets through: a known car and slot numbers with 32 bit keys. */
function cleanPlan(plan) {
  if (!plan || !planners.cars[plan.carId] || typeof plan.diff !== 'object') return null;
  const diff = Object.fromEntries(Object.entries(plan.diff ?? {})
    .filter(([slot, key]) => Number(slot) >= 0 && Number(slot) < SLOT_COUNT && Number.isInteger(key) && key >= 0 && key <= 0xffffffff));
  const author = String(plan.author ?? '').slice(0, 40);
  return { id: String(plan.id), name: String(plan.name ?? '').slice(0, 40), carId: plan.carId, diff, ...(author && { author }) };
}

function load() {
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(STORE)) ?? {};
  } catch {
    // A broken entry starts over.
  }
  const drafts = {};
  for (const [carId, diff] of Object.entries(stored.drafts ?? {})) {
    const plan = cleanPlan({ id: '', carId, diff });
    if (plan) drafts[carId] = plan.diff;
  }
  // Which car of the savegame was being planned, and what was not written into it yet.
  const { path, key } = stored.saved ?? {};
  const savedDrafts = Object.entries(stored.savedDrafts ?? {})
    .filter(([, keys]) => Array.isArray(keys) && keys.length === SLOT_COUNT && keys.every((k) => Number.isInteger(k) && k >= 0 && k <= 0xffffffff));
  return {
    carId: planners.cars[stored.carId] ? stored.carId : '240SX',
    drafts,
    plans: (Array.isArray(stored.plans) ? stored.plans : []).map(cleanPlan).filter(Boolean),
    saved: typeof path === 'string' && typeof key === 'string' ? { path, key } : null,
    savedDrafts: Object.fromEntries(savedDrafts.slice(-40)),
    category: typeof stored.category === 'string' ? stored.category : 'body',
    author: typeof stored.author === 'string' ? stored.author.slice(0, 40) : '',
    random: cleanSettings(stored.random),
  };
}

export function usePlanner(garage) {
  const [state, setState] = useState(load);
  const { saved, savedDrafts, category } = state;
  const setSaved = (value) => setState((s) => ({ ...s, saved: value })); // { path, key } of a car of the savegame
  const setSavedDrafts = (change) => setState((s) => ({ ...s, savedDrafts: change(s.savedDrafts) }));
  const setCategory = (value) => setState((s) => ({ ...s, category: value }));
  const [history, setHistory] = useState({}); // per car: { past, future }
  const [folder, setFolder] = useState(null); // the opened game folder
  const [remembered, setRemembered] = useState(null); // its handle from last time
  const [folderError, setFolderError] = useState(false);
  const [itemIds, setItemIds] = useState({});
  const [notice, setNotice] = useState(null); // [key, vars]
  const [thrown, setThrown] = useState(0); // random looks so far: the lists start over after each
  const [offerSave, setOfferSave] = useState(false); // ask for a savegame after the folder was chosen

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
    } catch {
      // Without storage the plans last until the page closes.
    }
  }, [state]);
  useEffect(() => {
    (async () => {
      const handle = await recallFolder();
      if (!handle) return;
      setRemembered(handle);
      if (await granted(handle)) setFolder(await fromHandle(handle));
    })().catch(() => setFolderError(true));
  }, []);

  const saveCars = (garage.profile?.cars ?? []).filter((c) => planners.cars[c.carId]);
  const car = saved && garage.profile?.path === saved.path ? saveCars.find((c) => c.key === saved.key) ?? null : null;
  const carId = car?.carId ?? state.carId;
  const planner = useMemo(() => openPlanner(planners, stock, carId), [carId]);
  const id = car ? `${saved.path}|${car.key}|${car.hash}` : carId;
  const original = car ? car.keys : planner.stock;
  const keys = car ? savedDrafts[id] ?? car.keys : withDiff(planner.stock, state.drafts[carId]);

  const put = (next) => {
    if (car) setSavedDrafts((all) => ({ ...all, [id]: next }));
    else setState((s) => ({ ...s, drafts: { ...s.drafts, [carId]: diffOf(next, planner.stock) } }));
  };
  const steps = history[id] ?? { past: [], future: [] };
  const setKeys = (next) => {
    if (next.every((k, i) => k === keys[i])) return;
    setHistory((all) => ({ ...all, [id]: { past: [...steps.past.slice(-49), keys], future: [] } }));
    setNotice(null);
    put(next);
  };
  const undo = () => {
    if (!steps.past.length) return;
    setHistory((all) => ({ ...all, [id]: { past: steps.past.slice(0, -1), future: [keys, ...steps.future] } }));
    put(steps.past.at(-1));
  };
  const redo = () => {
    if (!steps.future.length) return;
    setHistory((all) => ({ ...all, [id]: { past: [...steps.past, keys], future: steps.future.slice(1) } }));
    put(steps.future[0]);
  };

  const pickCar = (value) => {
    setNotice(null);
    if (value.startsWith('save:')) return setSaved({ path: garage.profile.path, key: value.slice(5) });
    setSaved(null);
    setState((s) => ({ ...s, carId: value }));
  };

  const savePlan = (name) => setState((s) => ({ ...s, plans: [{ id: `${Date.now()}`, name, carId, diff: diffOf(keys, planner.stock) }, ...s.plans].slice(0, 60) }));
  const deletePlan = (planId) => setState((s) => ({ ...s, plans: s.plans.filter((p) => p.id !== planId) }));
  /** Puts a saved plan on the car on screen; a plan of another car is moved over as far as it fits. */
  const loadPlan = (plan) => {
    const from = openPlanner(planners, stock, plan.carId);
    const planned = withDiff(from.stock, plan.diff);
    if (plan.carId === carId) return setKeys(planned);
    const moved = transfer(from, planned, planner);
    setKeys(moved.keys);
    setNotice(moved.missing ? ['planner.movedPartly', { n: moved.missing }] : ['planner.moved']);
  };
  /** Takes the look to another car and shows it there. */
  const copyTo = (target) => {
    const to = openPlanner(planners, stock, target);
    const moved = transfer(planner, keys, to);
    setSaved(null);
    setState((s) => ({ ...s, carId: target, drafts: { ...s.drafts, [target]: diffOf(moved.keys, to.stock) } }));
    setNotice(moved.missing ? ['planner.movedPartly', { n: moved.missing }] : ['planner.moved']);
  };

  /**
   * Takes over a shared design: onto the car on screen if it is that model, else onto a new one. It is
   * also kept among the plans, and Undo brings back what was there.
   */
  const importDesign = (text) => {
    const design = readDesign(text, planners, stock);
    if (!design) {
      setNotice(['planner.badDesign']);
      return false;
    }
    const target = openPlanner(planners, stock, design.carId);
    if (design.carId === carId) setKeys(applyDesign(keys, design.keys));
    else {
      const before = withDiff(target.stock, state.drafts[design.carId]);
      setHistory((all) => ({ ...all, [design.carId]: { past: [...(all[design.carId]?.past ?? []).slice(-49), before], future: [] } }));
      setSaved(null);
      setState((s) => ({ ...s, carId: design.carId, drafts: { ...s.drafts, [design.carId]: diffOf(design.keys, target.stock) } }));
    }
    const plan = { id: `${Date.now()}`, name: design.name, carId: design.carId, diff: diffOf(design.keys, target.stock), ...(design.author && { author: design.author }) };
    setState((s) => ({ ...s, plans: [plan, ...s.plans].slice(0, 60) }));
    const name = [design.name, design.author].filter(Boolean).join(' · ');
    setNotice(design.missing ? ['planner.importedPartly', { name, n: design.missing }] : ['planner.imported', { name }]);
    return true;
  };
  const exportDesign = (name) => writeDesign(planner, keys, name, state.author);
  const setAuthor = (value) => setState((s) => ({ ...s, author: value.slice(0, 40) }));
  const setRandom = (change) => setState((s) => ({ ...s, random: cleanSettings({ ...s.random, ...change }) }));
  /** Throws a new look, for one category or the whole car. Undo takes it back. */
  const randomize = (only) => {
    setKeys(randomLook(planner, keys, only, Math.random, state.random));
    setThrown((n) => n + 1);
  };

  /** Writes the look into a slot of the savegame's garage; `done` is the garage's message about it. */
  const write = (slot, unlock, done) => {
    const put = intoSlot(slot, carId, planner.stock, keys);
    const failed = garage.putLook(put.target, put.keys, { unlock }, done);
    if (failed) return setNotice(failed);
    const { path } = garage.profile;
    // Older unwritten looks and undo steps of what was in that slot would cover the new look.
    const stale = (entry) => entry.startsWith(`${path}|${slot.key}|`);
    setSavedDrafts((all) => Object.fromEntries(Object.entries(all).filter(([entry]) => !stale(entry) && !(car?.key === slot.key && entry === id))));
    if (car?.key !== slot.key) setHistory((all) => Object.fromEntries(Object.entries(all).filter(([entry]) => !stale(entry))));
    // From now on the car in that slot is the one being planned.
    setSaved({ path, key: slot.key });
    // The garage's own message under the top bar says that it worked.
    setNotice(null);
  };

  /** Opens the folder the player just chose; without a savegame the next thing to ask for is one. */
  const openFolder = async (make, handle) => {
    try {
      setFolder(await make());
      setFolderError(false);
      if (!garage.file) setOfferSave(true);
      if (handle) {
        rememberFolder(handle);
        setRemembered(handle);
      }
    } catch {
      setFolderError(true);
    }
  };
  const pickFolder = async () => {
    try {
      const handle = await window.showDirectoryPicker({ id: 'nfsu2', mode: 'read' });
      await openFolder(() => fromHandle(handle), handle);
    } catch (error) {
      if (error.name !== 'AbortError') setFolderError(true);
    }
  };
  const reconnect = async () => {
    if ((await remembered.requestPermission({ mode: 'read' })) !== 'granted') return;
    await openFolder(() => fromHandle(remembered), remembered);
  };
  const closeFolder = () => {
    setFolder(null);
    setRemembered(null);
    forgetFolder();
  };

  return {
    data: planners, planner, carId, keys, original, setKeys, undo, redo,
    canUndo: steps.past.length > 0, canRedo: steps.future.length > 0,
    car, saveCars, slots: garage.profile?.slots ?? [], pickCar, write,
    offerSave: offerSave && !garage.file,
    /** Ends the question for a savegame; `loaded` says that one was opened through it. */
    endOffer: (loaded) => {
      setOfferSave(false);
      if (loaded) setNotice(['planner.saveLoaded']);
    },
    plans: state.plans, savePlan, deletePlan, loadPlan, copyTo, exportDesign, importDesign, author: state.author, setAuthor, randomize, thrown, random: state.random, setRandom,
    folder, remembered, folderError, pickFolder, reconnect, closeFolder,
    pickFiles: (files) => openFolder(() => fromFiles(files)),
    category, setCategory,
    itemId: itemIds[category] ?? null,
    setItemId: (value) => setItemIds((all) => ({ ...all, [category]: value })),
    /** Opens an item in its category. */
    jump: (to, item) => {
      setCategory(to);
      setItemIds((all) => ({ ...all, [to]: item }));
    },
    notice,
  };
}
