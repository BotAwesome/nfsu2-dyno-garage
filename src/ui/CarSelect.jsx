import { UNIQUES } from '../physics/build.js';
import { MODES } from '../physics/model.js';
import { useI18n } from '../i18n/react.js';
import { ICONS } from './icons.jsx';
import { Window } from './kit.jsx';
import { carName } from './names.js';

export default function CarSelect({ game, config, onChange, onCar, onMode }) {
  const { t } = useI18n();
  const cars = [...game[config.dataset].cars].sort((a, b) => carName(a).localeCompare(carName(b)));
  const index = cars.findIndex((c) => c.id === config.carId);
  const step = (direction) => onCar(cars[(index + direction + cars.length) % cars.length].id);
  const allLevel = config.levels.every((l) => l === config.levels[0]) ? config.levels[0] : null;
  const allUnique = UNIQUES.every((key) => config.uniques[key]);

  return (
    <Window title={t('car.title')}>
      <div className="grid gap-3 @3xl:grid-cols-2">
        <div className="sheet grid content-start gap-3">
          <div className="flex items-center gap-3">
            <button type="button" className="round" aria-label={t('car.prev')} onClick={() => step(-1)}>←</button>
            <select className="min-w-0 flex-1 text-center text-xl font-semibold text-lime italic" aria-label={t('car.choose')} value={config.carId} onChange={(e) => onCar(e.target.value)}>
              {cars.map((c) => <option key={c.id} value={c.id}>{carName(c)}</option>)}
            </select>
            <button type="button" className="round" aria-label={t('car.next')} onClick={() => step(1)}>→</button>
          </div>
          <div role="group" aria-label={t('car.upgrades')} className="grid grid-cols-2 gap-2 @md:grid-cols-4">
            {[0, 1, 2, 3].map((level) => (
              <button type="button" key={level} className="gbtn" aria-pressed={allLevel === level} onClick={() => onChange({ levels: new Array(10).fill(level), parts: undefined })}>{t(`level.${level}`)}</button>
            ))}
          </div>
          <button type="button" className="gbtn" aria-pressed={allUnique} onClick={() => onChange({ uniques: allUnique ? {} : Object.fromEntries(UNIQUES.map((key) => [key, true])) })}>{t('car.unique')}</button>
        </div>
        <div className="sheet grid content-start gap-2">
          <div role="group" aria-label={t('car.race')} className="flex flex-wrap gap-2">
            {MODES.map((mode) => (
              <button type="button" key={mode} className="gbtn grid flex-1 justify-items-center gap-1 px-2 py-2 text-sm" aria-pressed={config.mode === mode} onClick={() => onMode(mode)}>
                {ICONS[mode]}
                <span>{t(`mode.${mode}`)}</span>
              </button>
            ))}
          </div>
          <p className="m-0 text-center text-lime italic">{t(`modeHint.${config.mode}`)}</p>
        </div>
      </div>
    </Window>
  );
}
