import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useI18n } from '../../i18n/react.js';
import { intoSlot } from '../../planner/design.js';
import Glyph from '../Glyph.jsx';
import { carName } from '../names.js';
import { carPicture } from '../pictures.js';
import { slotName } from '../slotName.js';
import { PHONE, reveal } from '../useMedia.js';

/** Into the savegame: the player picks the garage slot the look goes into. */
export default function ToSave({ state, game, garage }) {
  const { t, num } = useI18n();
  const [chosen, setChosen] = useState(null); // key of the picked slot
  const [unlock, setUnlock] = useState(false);
  const [agreed, setAgreed] = useState(null); // key of the slot whose car may be replaced
  const action = useRef(null);

  if (!garage.file) return <p className="m-0 text-sm italic">{t('planner.needSave')} <a className="text-lime underline" href="#garage">{t('garage.title')}</a></p>;

  const mine = state.slots.filter((s) => s.group === 'myCars');
  const filled = mine.filter((s) => s.car);
  const empty = mine.find((s) => !s.car);
  const groups = [
    ['career', t('garage.careerCars'), state.slots.filter((s) => s.group !== 'myCars')],
    ['mine', t('garage.myCars', { n: filled.length, max: mine.length }), [...filled, ...(empty ? [empty] : [])]],
  ];
  const known = (car) => game.original.cars.find((c) => c.id === car.carId);
  const titleOf = (car) => (known(car) ? carName(known(car)) : t('garage.unknown'));

  // To start with: the slot of the car being planned, else a free one.
  const shown = groups.flatMap(([, , slots]) => slots);
  const target = shown.find((s) => s.key === chosen)
    ?? shown.find((s) => s.key === state.car?.key)
    ?? shown.find((s) => !s.car && !s.locked)
    ?? shown.find((s) => !s.car)
    ?? null;

  const kind = !target ? null : !target.car ? 'new' : target.car.carId === state.carId ? 'apply' : 'replace';
  const unlockable = !!target && target.group !== 'myCars' && !(kind === 'apply' && target.unlocked);
  const unlocking = unlock && unlockable;
  const differs = kind === 'apply' && intoSlot(target, state.carId, state.planner.stock, state.keys).keys.some((k, i) => k !== target.car.keys[i]);
  const ready = kind === 'new' || (kind === 'replace' && agreed === target.key) || (kind === 'apply' && (differs || unlocking));

  const pick = (slot) => {
    flushSync(() => setChosen(slot.key));
    // On a phone the button is below all the slots.
    if (matchMedia(PHONE).matches) reveal(action.current, 'nearest');
  };
  const write = () => {
    setAgreed(null);
    state.write(target, unlocking, ['planner.written', { slot: slotName(t, target) }]);
  };

  return (
    <div className="grid gap-3">
      {groups.map(([id, title, slots]) => (
        <fieldset key={id} className="slot-group">
          <legend className="subtitle">{title}</legend>
          <div className="picks picks-slots">
            {slots.map((slot) => (
              <label key={slot.key} className="pick">
                <input type="radio" className="sr-only" name="planner-slot" checked={slot === target} disabled={!!slot.car && !known(slot.car)} onChange={() => pick(slot)} />
                <span className="text-xs text-soft">{slotName(t, slot)}</span>
                <span className="pick-picture slot-picture">
                  {slot.car && known(slot.car) ? <img src={carPicture(slot.car.carId)} alt="" loading="lazy" /> : <Glyph name={slot.locked ? 'lock' : 'plus'} />}
                </span>
                <span className="pick-name">{slot.car ? titleOf(slot.car) : t('planner.slotFree')}</span>
                {(slot.key === state.car?.key || (!slot.car && slot.locked)) && (
                  <span className="pick-note">{slot.key === state.car?.key ? t('planner.slotThis') : t('garage.locked')}</span>
                )}
                <span className="pick-check" aria-hidden="true"><Glyph name="check" /></span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      <div ref={action} className="slot-action">
        {target && (
          <p className="m-0 text-sm italic" role="status">
            <span className="text-lime">{slotName(t, target)}:</span>{' '}
            {kind === 'replace' ? <span className="text-amber">{t('garage.replaceHint', { car: titleOf(target.car) })}</span> : t(kind === 'new' ? 'planner.slotNew' : 'planner.slotKeeps')}
            {kind === 'new' && target.locked && <span className="text-amber"> {t('garage.lockedHint')}</span>}
          </p>
        )}
        {kind === 'replace' && (
          <label className="slot-check">
            <input type="checkbox" checked={agreed === target.key} onChange={(e) => setAgreed(e.target.checked ? target.key : null)} />
            <span>{t('planner.replaceOk', { car: titleOf(target.car) })}</span>
          </label>
        )}
        {unlockable && (
          <label className="slot-check">
            <input type="checkbox" checked={unlock} onChange={(e) => setUnlock(e.target.checked)} />
            <span>{t('planner.unlock')}</span>
          </label>
        )}
        <button type="button" className="gbtn gbtn-run" disabled={!ready} onClick={write}>
          <Glyph name="editor" /> {t(kind === 'apply' ? 'planner.writeCar' : kind === 'replace' ? 'planner.writeReplace' : 'planner.writeSlot')}
        </button>
        <p className="m-0 text-xs text-soft italic">{garage.unsaved ? t('planner.thenSave') : t('planner.writeHint', { n: num(state.slots.filter((s) => !s.car).length, 0) })}</p>
      </div>
    </div>
  );
}
