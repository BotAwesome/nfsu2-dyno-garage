import { useId, useRef, useState } from 'react';
import { useI18n } from '../../i18n/react.js';
import Glyph from '../Glyph.jsx';
import { carName } from '../names.js';
import { slotName } from '../slotName.js';
import { itemLabel, optionLabel } from './names.js';

/** The items that differ from the car as it was. */
export function changedItems({ planner, keys, original }) {
  const changed = planner.allItems(keys).filter((item) => item.slots.some((slot) => keys[slot] !== original[slot]));
  // A widebody changes doors and layouts along with it: one entry says that.
  return changed.filter((item) => !(item.fixed && changed.some((c) => c.id === 'widebody')));
}

/** The list of changes; each can be taken back on its own. */
export function Changes({ state, onShow }) {
  const { t } = useI18n();
  const { planner, keys, original } = state;
  const listed = changedItems(state);
  const back = (item) => {
    if (item.id === 'widebody') return state.setKeys(planner.choose(item, keys, original[item.slots[0]]));
    const next = [...keys];
    for (const slot of item.slots) next[slot] = original[slot];
    state.setKeys(next);
  };
  if (!listed.length) return <p className="m-0 text-sm text-soft italic">{t('planner.noChanges')}</p>;
  // A vinyl colour says whose layer it is.
  const labelOf = (item) => (item.layer !== undefined && item.index !== undefined ? `${t('planner.layer', { n: item.layer + 1 })} · ${itemLabel(t, item)}` : itemLabel(t, item));
  return (
    <ul className="changes">
      {listed.map((item) => (
        <li key={item.id}>
          <button type="button" className="change" onClick={() => onShow(item)}>
            <span className="text-soft">{labelOf(item)}</span> {optionLabel(t, planner, item, planner.current(item, keys))}
          </button>
          <button type="button" className="round" aria-label={`${labelOf(item)}: ${t('planner.resetItem')}`} onClick={() => back(item)}><Glyph name="cross" /></button>
        </li>
      ))}
    </ul>
  );
}

/** Saved plans: keep this look, bring one back, or take it to another car. */
export function Plans({ state, game }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const nameOf = (id) => carName(game.original.cars.find((c) => c.id === id));
  const keep = (event) => {
    event.preventDefault();
    state.savePlan(name.trim() || `${nameOf(state.carId)} ${state.plans.length + 1}`);
    setName('');
  };

  return (
    <div className="grid gap-3">
      <form className="flex flex-wrap gap-2" onSubmit={keep}>
        <input className="search flex-1" maxLength={40} aria-label={t('planner.planName')} placeholder={t('planner.planName')} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="gbtn"><Glyph name="save" /> {t('planner.keep')}</button>
      </form>
      {state.plans.length > 0 && (
        <ul className="plans">
          {state.plans.map((plan) => (
            <li key={plan.id}>
              <button type="button" className="change" onClick={() => state.loadPlan(plan)}>
                {plan.name} <span className="text-soft">{[nameOf(plan.carId), plan.author].filter(Boolean).join(' · ')}</span>
              </button>
              <button type="button" className="round" aria-label={`${plan.name}: ${t('planner.remove')}`} onClick={() => state.deletePlan(plan.id)}><Glyph name="cross" /></button>
            </li>
          ))}
        </ul>
      )}
      <label className="grid gap-1 text-sm italic">
        {t('planner.copyTo')}
        <select value="" onChange={(e) => state.copyTo(e.target.value)}>
          <option value="" disabled>{t('planner.chooseCar')}</option>
          {game.original.cars.filter((c) => c.id !== state.carId).map((c) => <option key={c.id} value={c.id}>{carName(c)}</option>)}
        </select>
      </label>
      <Share state={state} carName={nameOf(state.carId)} />
    </div>
  );
}

/** Passing a design on as JSON, as a file or as text, and taking one over. */
function Share({ state, carName: fallback }) {
  const { t } = useI18n();
  const id = useId();
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [copied, setCopied] = useState(null); // 'planner.copied' | 'planner.copyFailed'
  const field = useRef(null);
  const name = title.trim() || fallback;

  const save = () => {
    const url = URL.createObjectURL(new Blob([state.exportDesign(name)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `dyno-garage-${state.carId}-${name.replace(/[^\p{L}\p{N}]+/gu, '-')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copy = async () => {
    const design = state.exportDesign(name);
    try {
      await navigator.clipboard.writeText(design);
      setCopied('planner.copied');
    } catch {
      // Without the clipboard the text goes into the field, ready to be copied by hand.
      setText(design);
      setCopied('planner.copyFailed');
      requestAnimationFrame(() => field.current?.select());
    }
  };
  const take = (design) => {
    setCopied(null);
    if (state.importDesign(design)) setText('');
  };
  const open = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    // Longer than any design: not read at all.
    if (file) take(file.size > 65536 ? '' : await file.text());
  };

  return (
    <div className="grid gap-2">
      <h3 className="subtitle m-0">{t('planner.share')}</h3>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-2">
        <label className="grid gap-1 text-sm italic">
          {t('planner.designName')}
          <input className="search" maxLength={40} placeholder={fallback} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm italic">
          {t('planner.author')}
          <input className="search" maxLength={40} autoComplete="nickname" value={state.author} onChange={(e) => state.setAuthor(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="gbtn" onClick={save}><Glyph name="save" /> {t('planner.exportFile')}</button>
        <button type="button" className="gbtn" onClick={copy}><Glyph name="link" /> {t('planner.copyJson')}</button>
        <label className="gbtn file-button">
          <Glyph name="folder" /> {t('planner.importFile')}
          <input type="file" className="sr-only" accept=".json,application/json" onChange={open} />
        </label>
      </div>
      {copied && <p className="m-0 text-sm text-lime italic" role="status">{t(copied)}</p>}
      <label className="grid gap-1 text-sm italic" htmlFor={id}>{t('planner.pasteJson')}</label>
      <textarea id={id} ref={field} className="design-text" rows={4} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" className="gbtn gbtn-run justify-self-start" disabled={!text.trim()} onClick={() => take(text)}>{t('planner.load')}</button>
    </div>
  );
}

/** Into the savegame: onto the saved car being planned, or into a free slot as a new car. */
export function ToSave({ state, garage }) {
  const { t, num } = useI18n();
  const id = useId();
  const [unlock, setUnlock] = useState(false);
  const [slotKey, setSlotKey] = useState('');
  const { car } = state;

  if (!garage.file) return <p className="m-0 text-sm italic">{t('planner.needSave')} <a className="text-lime underline" href="#garage">{t('garage.title')}</a></p>;

  const free = state.slots.filter((s) => !s.car && !s.locked);
  const target = free.find((s) => s.key === slotKey) ?? free[0];
  const career = car ? car.group !== 'myCars' : target && target.group !== 'myCars';
  const dirty = state.keys.some((k, i) => k !== state.original[i]);

  return (
    <div className="grid gap-2">
      {!car && (
        target
          ? (
            <label className="grid gap-1 text-sm italic" htmlFor={id}>
              {t('planner.slot')}
              <select id={id} value={target.key} onChange={(e) => setSlotKey(e.target.value)}>
                {free.map((s) => <option key={s.key} value={s.key}>{slotName(t, s)}</option>)}
              </select>
            </label>
          )
          : <p className="m-0 text-sm text-amber italic">{t('planner.noSlot')}</p>
      )}
      {career && (
        <label className="flex items-start gap-2 text-sm italic">
          <input type="checkbox" className="mt-1" checked={unlock} onChange={(e) => setUnlock(e.target.checked)} />
          <span>{t('planner.unlock')}</span>
        </label>
      )}
      <button
        type="button"
        className="gbtn gbtn-run"
        disabled={car ? !dirty && !unlock : !target}
        onClick={() => state.write(car ? null : { group: target.group, slot: target.slot, carId: state.carId }, unlock && career)}
      >
        <Glyph name="editor" /> {car ? t('planner.writeCar') : t('planner.writeSlot')}
      </button>
      <p className="m-0 text-xs text-soft italic">{garage.unsaved ? t('planner.thenSave') : t('planner.writeHint', { n: num(free.length, 0) })}</p>
    </div>
  );
}
