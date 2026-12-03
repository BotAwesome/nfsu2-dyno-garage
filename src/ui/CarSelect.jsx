import { useState } from 'react';
import { UNIQUES } from '../physics/build.js';
import { useI18n } from '../i18n/react.js';
import { stockFacts } from '../stock.js';
import CarGrid, { CarFacts } from './CarPicker.jsx';
import { Window } from './kit.jsx';
import Modal, { autofocus } from './Modal.jsx';
import { carName } from './names.js';
import { carPicture } from './pictures.js';
import Glyph from './Glyph.jsx';

/** The car on the dyno: which one, its upgrades and its base values. */
export default function CarSelect({ game, config, fromSave, onChange, onCar }) {
  const { t, num, power } = useI18n();
  const [picking, setPicking] = useState(false);
  const cars = [...game[config.dataset].cars].sort((a, b) => carName(a).localeCompare(carName(b)));
  const index = cars.findIndex((c) => c.id === config.carId);
  const step = (direction) => onCar(cars[(index + direction + cars.length) % cars.length].id);
  const allLevel = config.levels.every((l) => l === config.levels[0]) ? config.levels[0] : null;
  const allUnique = UNIQUES.every((key) => config.uniques[key]);
  const facts = stockFacts(game, config.dataset).get(config.carId);

  return (
    <Window title={t('car.title')} aside={fromSave && <a href="#garage" className="text-xs text-amber italic"><Glyph name="save" /> {t('car.fromSave')}</a>}>
      <div className="grid gap-3 @3xl:grid-cols-2">
        <div className="sheet grid content-start gap-3 max-md:gap-2 max-md:p-2">
          <div className="flex items-center gap-2">
            <button type="button" className="round" aria-label={t('car.prev')} onClick={() => step(-1)}><Glyph name="left" /></button>
            <button type="button" className="gbtn grid min-w-0 flex-1 justify-items-center gap-1 px-2 max-md:gap-0.5" aria-haspopup="dialog" onClick={() => setPicking(true)}>
              <img src={carPicture(config.carId)} alt="" width="400" height="225" className="h-auto w-full max-w-80 max-md:max-w-56" />
              <span className="text-lg text-lime @max-md:text-base">{carName(cars[index])}</span>
              <span className="text-xs md:hidden">{power(facts.kw)} · {num(facts.kg, 0)} kg · {facts.drive}</span>
              <span className="text-xs text-soft">{t('car.choose')} <Glyph name="down" /></span>
            </button>
            <button type="button" className="round" aria-label={t('car.next')} onClick={() => step(1)}><Glyph name="right" /></button>
          </div>
          <div role="group" aria-label={t('car.upgrades')} className="flex flex-wrap gap-1.5">
            {[0, 1, 2, 3].map((level) => (
              <button type="button" key={level} className="gbtn min-w-min! flex-1 px-1 text-sm" aria-pressed={allLevel === level} onClick={() => onChange({ levels: new Array(10).fill(level), parts: undefined })}>{t(`level.${level}`)}</button>
            ))}
          </div>
          <button type="button" className="gbtn" aria-pressed={allUnique} onClick={() => onChange({ uniques: allUnique ? {} : Object.fromEntries(UNIQUES.map((key) => [key, true])) })}><Glyph name="star" /> {t('car.unique')}</button>
        </div>
        <div className="sheet grid content-start gap-2 max-md:hidden">
          <CarFacts facts={facts} />
          <p className="m-0 text-center text-xs text-soft italic">{t('pick.stock')}</p>
        </div>
      </div>
      {picking && (
        <Modal title={t('car.choose')} onClose={() => setPicking(false)} dismissable wide>
          <form method="dialog" className="grid gap-3">
            <div className="flex justify-end">
              <button className="gbtn" ref={autofocus}>{t('garage.cancel')}</button>
            </div>
            <CarGrid game={game} dataset={config.dataset} current={config.carId} onPick={(car) => onCar(car.id)} />
          </form>
        </Modal>
      )}
    </Window>
  );
}
