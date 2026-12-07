// The garage of the opened savegame: career slots and "My Cars", filled and free, and what can be
// done with the chosen car.
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useI18n } from '../i18n/react.js';
import CarGrid from './CarPicker.jsx';
import Modal, { autofocus } from './Modal.jsx';
import { carName } from './names.js';
import { carPicture } from './pictures.js';
import { CUSTOM_CARS } from '../data/custom.js';
import { physicsId } from '../save/garage.js';
import { slotName } from './slotName.js';
import { PHONE, reveal } from './useMedia.js';
import { useRevived } from './version.js';
import Glyph from './Glyph.jsx';
import SlotPicker from './SlotPicker.jsx';

export default function GarageSlots({ game, garage }) {
  const { t, num } = useI18n();
  const revived = useRevived();
  const { profile, edit, datasetName, drafts } = garage;
  const [picking, setPicking] = useState(null); // slot that gets a car
  const [removing, setRemoving] = useState(null); // slot that loses its car
  const [moving, setMoving] = useState(null); // { how: 'copy' | 'swap', slot }: the slot whose car goes elsewhere
  const [resetting, setResetting] = useState(null); // slot whose car goes back to series
  const actions = useRef(null);
  // On a phone the actions of the chosen car are below all the slots.
  const pick = (car) => {
    flushSync(() => garage.pick(car));
    if (matchMedia(PHONE).matches) reveal(actions.current, 'nearest');
  };
  const cars = game[datasetName].cars;
  const nameOf = (carId) => carName(cars.find((c) => c.id === carId));
  const known = (car) => cars.some((c) => c.id === physicsId(car));
  // Custom cars of Underground 2 Revived have a name here and are tuned as the car they are built on.
  const titleOf = (car) => (car.custom ? CUSTOM_CARS.find((c) => c.id === car.carId)?.name : known(car) ? nameOf(car.carId) : null) ?? t('garage.unknown');

  const career = profile.slots.filter((s) => s.group !== 'myCars');
  const mine = profile.slots.filter((s) => s.group === 'myCars');
  const filled = mine.filter((s) => s.car);
  const free = mine.find((s) => !s.car);
  const carCount = profile.slots.filter((s) => s.car).length;
  const active = edit?.path === profile.path ? profile.slots.find((s) => s.key === edit.car.key) : null;

  const card = (slot) => {
    const { car } = slot;
    return (
      <li key={slot.key} className="grid">
        {car ? (
          <button type="button" className="gbtn grid content-start justify-items-start gap-0.5 px-3 py-2 text-left max-md:px-2" aria-pressed={active?.key === slot.key} disabled={!known(car)} onClick={() => pick(car)}>
            <span className="text-xs text-soft">{slotName(t, slot)}</span>
            {known(car) && <img src={carPicture(car.carId)} alt="" width="400" height="225" className="h-auto w-full max-w-56 justify-self-center" />}
            <span className="max-w-full truncate max-md:whitespace-normal">{titleOf(car)}</span>
            {slot.unlocked && <span className="text-xs text-soft"><Glyph name="unlock" /> {t('garage.unlocked')}</span>}
            {drafts[garage.draftKey(car)] && <span className="text-xs text-amber">● {t('garage.changed')}</span>}
          </button>
        ) : (
          <button type="button" className="gbtn grid content-start justify-items-start gap-0.5 border-dashed px-3 py-2 text-left max-md:px-2" onClick={() => setPicking(slot)}>
            <span className="text-xs text-soft">{slotName(t, slot)}{slot.locked && <> · <Glyph name="lock" /> {t('garage.locked')}</>}</span>
            <span className="text-lime"><Glyph name="plus" /> {t('garage.add')}</span>
          </button>
        )}
      </li>
    );
  };

  const grid = 'm-0 grid list-none grid-cols-2 gap-2 p-0 @3xl:grid-cols-5';

  return (
    <>
      <div className="@container grid content-start gap-3 @7xl:col-start-1 @7xl:row-start-1">
        <section className="grid gap-2" aria-labelledby="garage-career">
          <h3 id="garage-career" className="subtitle m-0">{t('garage.careerCars')}</h3>
          <ul className={grid}>{career.map(card)}</ul>
          {revived && career.some((s) => s.group.startsWith('extra')) && <p className="m-0 text-xs text-soft italic">{t('garage.webSlots')}</p>}
        </section>
        <section className="grid gap-2" aria-labelledby="garage-mine">
          <h3 id="garage-mine" className="subtitle m-0">{t('garage.myCars', { n: filled.length, max: mine.length })}</h3>
          <ul className={grid}>{[...filled, ...(free ? [free] : [])].map(card)}</ul>
        </section>
      </div>

      {active?.car && (
        <div ref={actions} className="cell grid gap-2 p-3 @7xl:col-start-2 @7xl:row-span-2 @7xl:row-start-1">
          <p className="m-0 text-lime italic">{t('garage.editing', { car: titleOf(active.car) })}</p>
          <a className="gbtn gbtn-run" href="#tuning"><Glyph name="tune" /> {t('garage.tune')}</a>
          <p className="m-0 text-xs text-soft italic">{t('garage.editingHint')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="gbtn" onClick={() => setPicking(active)}><Glyph name="swap" /> {t('garage.swap')}</button>
            <button type="button" className="gbtn" onClick={() => setRemoving(active)}><Glyph name="trash" /> {t('garage.remove')}</button>
            {active.group !== 'myCars' && (
              <button type="button" className="gbtn" disabled={active.unlocked} onClick={() => garage.unlock([active], ['garage.done.unlocked', { car: titleOf(active.car) }])}>
                <Glyph name="unlock" /> {t(active.unlocked ? 'garage.unlocked' : 'garage.unlock')}
              </button>
            )}
          </div>
          {active.group !== 'myCars' && <p className="m-0 text-xs text-soft italic">{t('garage.unlockHint')}</p>}
          {active.car.custom ? <p className="m-0 text-xs text-soft italic">{t('garage.customCar')}</p> : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="gbtn" onClick={() => setMoving({ how: 'copy', slot: active })}><Glyph name="copy" /> {t('garage.copy')}</button>
              <button type="button" className="gbtn" disabled={carCount < 2} onClick={() => setMoving({ how: 'swap', slot: active })}><Glyph name="swap" /> {t('garage.exchange')}</button>
              <button type="button" className="gbtn" onClick={() => setResetting(active)}><Glyph name="undo" /> {t('garage.series')}</button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="gbtn" disabled={!drafts[garage.draftKey(active.car)]} onClick={garage.revert}>{t('garage.revert')}</button>
            <button type="button" className="gbtn" onClick={garage.leave}>{t('garage.stop')}</button>
          </div>
        </div>
      )}

      {picking && (
        <Modal title={t(picking.car ? 'garage.swapTitle' : 'garage.addTitle', { slot: slotName(t, picking) })} onClose={() => setPicking(null)} dismissable wide>
          <p className="mt-0 text-sm italic">{t('garage.pickHint')}</p>
          {picking.car && <p className="text-sm text-amber italic">{t('garage.replaceHint', { car: titleOf(picking.car) })}</p>}
          {picking.locked && <p className="text-sm text-amber italic">{t('garage.lockedHint')}</p>}
          <form method="dialog" className="grid gap-3">
            <div className="flex justify-end">
              <button className="gbtn" ref={autofocus}>{t('garage.cancel')}</button>
            </div>
            <CarGrid game={game} dataset={datasetName} current={picking.car?.carId} onPick={(car) => garage.addCar(picking, car.id, ['garage.done.added', { car: carName(car), slot: slotName(t, picking) }])} />
          </form>
        </Modal>
      )}

      {moving && (
        <SlotPicker
          title={t(moving.how === 'copy' ? 'garage.copyTitle' : 'garage.exchangeTitle', { car: titleOf(moving.slot.car) })}
          hint={t(moving.how === 'copy' ? 'garage.copyHint' : 'garage.exchangeHint')}
          slots={profile.slots.filter((s) => s.key !== moving.slot.key && (moving.how === 'copy' || s.car))}
          label={(s) => titleOf(s.car)}
          note={(s) => (s.car && moving.how === 'copy' ? t('garage.willReplace') : s.car?.custom ? t('garage.customShort') : null)}
          disabled={(s) => moving.how === 'swap' && !!s.car?.custom}
          onPick={(to) => {
            const { how, slot } = moving;
            setMoving(null);
            if (how === 'copy') garage.copyCar(slot, to, ['garage.done.copied', { car: titleOf(slot.car), slot: slotName(t, to) }]);
            else garage.swapCars(slot, to, ['garage.done.exchanged', { a: slotName(t, slot), b: slotName(t, to) }]);
          }}
          onClose={() => setMoving(null)}
        />
      )}

      {resetting && (
        <Modal title={t('garage.seriesTitle', { car: titleOf(resetting.car) })} onClose={() => setResetting(null)}>
          <p className="text-sm italic">{t('garage.seriesText')}</p>
          <form method="dialog" className="flex flex-wrap justify-end gap-2">
            <button className="gbtn" onClick={() => garage.resetCar(resetting, ['garage.done.series', { car: titleOf(resetting.car) }])}><Glyph name="undo" /> {t('garage.series')}</button>
            <button className="gbtn gbtn-run" ref={autofocus}>{t('garage.keep')}</button>
          </form>
        </Modal>
      )}

      {removing && (
        <Modal title={t('garage.removeTitle', { car: titleOf(removing.car) })} onClose={() => setRemoving(null)}>
          <p className="text-sm italic">{t('garage.removeText', { slot: slotName(t, removing) })}</p>
          <form method="dialog" className="flex flex-wrap justify-end gap-2">
            <button className="gbtn" onClick={() => garage.removeCar(removing, ['garage.done.removed', { car: titleOf(removing.car) }])}><Glyph name="trash" /> {t('garage.remove')}</button>
            <button className="gbtn gbtn-run" ref={autofocus}>{t('garage.keep')}</button>
          </form>
        </Modal>
      )}
    </>
  );
}
