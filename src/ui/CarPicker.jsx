// Choosing a car by its picture and its base values instead of by name only.
import { useId, useState } from 'react';
import { useI18n } from '../i18n/react.js';
import { ORDERS, stockFacts } from '../stock.js';
import { carName } from './names.js';
import { carPicture } from './pictures.js';

const BARS = [['results.accel', 'accel'], ['results.topSpeed', 'top'], ['results.handling', 'handling']];

/** The base values of one car as it leaves the dealer. */
export function CarFacts({ facts }) {
  const { t, num, speed, power } = useI18n();
  const rows = [
    ['stat.power', power(facts.kw)],
    ['stat.mass', `${num(facts.kg, 0)} kg`],
    ['stat.drive', facts.drive],
    ['results.zero60', t('results.sec', { v: num(Math.floor(facts.t60 * 100) / 100, 2) })],
    ['results.topSpeed', speed(facts.vmax)],
  ];
  return (
    <div className="grid content-start gap-2">
      <dl className="facts">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-1">
        {BARS.map(([label, key]) => (
          <div key={key} className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] items-center gap-2 text-xs italic">
            <span className="truncate">{t(label)}</span>
            <span className="bar" role="meter" aria-label={t(label)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(facts[key] * 100)}>
              <span style={{ width: `${facts[key] * 100}%` }} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * All cars as cards. Each card's button covers it and carries the car's name; inside a dialog form
 * a click also closes the dialog.
 */
export default function CarGrid({ game, dataset, current, onPick }) {
  const { t } = useI18n();
  const id = useId();
  const [order, setOrder] = useState('name');
  const facts = stockFacts(game, dataset);
  const cars = [...game[dataset].cars].sort((a, b) => carName(a).localeCompare(carName(b)));
  if (ORDERS[order]) cars.sort((a, b) => ORDERS[order](facts.get(a.id), facts.get(b.id)));

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="text-sm italic">{t('pick.order')}</label>
        <select id={id} value={order} onChange={(e) => setOrder(e.target.value)}>
          {Object.keys(ORDERS).map((key) => <option key={key} value={key}>{t(`pick.${key}`)}</option>)}
        </select>
      </div>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(15rem,100%),1fr))] gap-2 p-0">
        {cars.map((car) => (
          <li key={car.id} className="grid">
            <article className="car-card" data-current={car.id === current || undefined}>
              <img src={carPicture(car.id)} alt="" width="400" height="225" />
              <h2>
                <button className="card-link" aria-current={car.id === current || undefined} onClick={() => onPick(car)}>{carName(car)}</button>
              </h2>
              <CarFacts facts={facts.get(car.id)} />
            </article>
          </li>
        ))}
      </ul>
    </div>
  );
}
