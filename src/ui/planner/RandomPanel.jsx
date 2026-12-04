import { useI18n } from '../../i18n/react.js';
import { AREAS, CHOICES } from '../../planner/random.js';
import Glyph from '../Glyph.jsx';
import { Filters } from './Options.jsx';

/** What the dice may do with the whole car; the car stays in view while they are thrown. */
export default function RandomPanel({ state }) {
  const { t } = useI18n();
  const { random: settings, setRandom } = state;
  const toggle = (area, on) => setRandom({ areas: on ? [...settings.areas, area] : settings.areas.filter((a) => a !== area) });
  const label = {
    widebody: { never: 'planner.randomNever', sometimes: 'planner.randomSometimes', always: 'planner.randomAlways' },
    layers: { any: 'planner.randomAny' },
    decals: { few: 'planner.randomFew', many: 'planner.randomMany' },
  };
  const rows = [
    ['widebody', t('planner.item.widebody'), 'body'],
    ['layers', t('planner.randomLayers'), 'vinyls'],
    ['decals', t('planner.category.decals'), 'decals'],
  ];

  return (
    <div className="grid gap-3">
      <button type="button" className="gbtn gbtn-run gbtn-big" disabled={!settings.areas.length} onClick={() => state.randomize()}><Glyph name="dice" /> {t('planner.randomHere')}</button>
      <fieldset className="slot-group">
        <legend className="subtitle">{t('planner.randomAreas')}</legend>
        <div className="chips">
          {AREAS.map((area) => (
            <label key={area} className="chip">
              <input type="checkbox" className="sr-only" checked={settings.areas.includes(area)} onChange={(e) => toggle(area, e.target.checked)} />
              {settings.areas.includes(area) && <Glyph name="check" className="mr-1" />}{t(`planner.category.${area}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {rows.filter(([, , area]) => settings.areas.includes(area)).map(([name, title]) => (
        <div key={name} className="grid gap-1">
          <span className="text-sm text-soft italic">{title}</span>
          <Filters name={`random-${name}`} label={title} value={settings[name]} onChange={(v) => setRandom({ [name]: v })} values={CHOICES[name].map((v) => [v, label[name][v] ? t(label[name][v]) : String(v)])} />
        </div>
      ))}
      <label className="slot-check">
        <input type="checkbox" checked={settings.carbon} onChange={(e) => setRandom({ carbon: e.target.checked })} />
        <span>{t('planner.randomCarbon')}</span>
      </label>
    </div>
  );
}
