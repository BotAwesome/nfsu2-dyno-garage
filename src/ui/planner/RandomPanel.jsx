import { useState } from 'react';
import { useI18n } from '../../i18n/react.js';
import { DECAL_PLACES } from '../../planner/model.js';
import { AREAS, CHOICES } from '../../planner/random.js';
import Glyph from '../Glyph.jsx';
import { itemLabel } from './names.js';
import { Filters } from './Options.jsx';

/** What the dice may do with the whole car; the car stays in view while they are thrown. */
export default function RandomPanel({ state }) {
  const { t } = useI18n();
  const { random: settings, setRandom, planner } = state;
  const [view, setView] = useState('simple');
  const toggle = (area, on) => setRandom({ areas: on ? [...settings.areas, area] : settings.areas.filter((a) => a !== area) });
  const label = {
    widebody: { never: 'planner.randomNever', sometimes: 'planner.randomSometimes', always: 'planner.randomAlways' },
    layers: { any: 'planner.randomAny' },
    decals: { none: 'planner.randomNever', few: 'planner.randomFew', many: 'planner.randomMany' },
  };
  const rows = [
    ['widebody', t('planner.item.widebody'), 'body'],
    ['layers', t('planner.randomLayers'), 'vinyls'],
    ['decals', t('planner.category.decals'), 'decals'],
  ];

  /** What a throw of the whole car touches in one area, as [id, name]. */
  const partsOf = (area) => {
    if (area === 'decals') return DECAL_PLACES.map((p) => [`decal-${p.id}`, t(`planner.place.${p.id}`)]);
    const items = planner.categories.find((c) => c.id === area).items;
    // Of the extras only what shows on the standing car is thrown.
    return items.filter((i) => area !== 'extras' || i.id === 'neon' || i.id === 'headlightColour').map((i) => [i.id, itemLabel(t, i)]);
  };
  /** Whether a part takes part in a throw: its area does and it is not left out. */
  const on = (area, id) => settings.areas.includes(area) && !settings.off.includes(id);
  /** Sets which parts of an area take part; an area without any is switched off. */
  const take = (area, wanted) => {
    const ids = partsOf(area).map(([id]) => id);
    const others = settings.areas.filter((a) => a !== area);
    setRandom({
      areas: wanted.length ? [...others, area] : others,
      off: [...settings.off.filter((id) => !ids.includes(id)), ...(wanted.length ? ids.filter((id) => !wanted.includes(id)) : [])],
    });
  };
  const keep = (area, id, checked) => {
    const wanted = partsOf(area).map(([p]) => p).filter((p) => (p === id ? checked : on(area, p)));
    take(area, wanted);
  };
  const advanced = t('planner.randomAdvanced') + (settings.off.length ? ` (${settings.off.length})` : '');

  return (
    <div className="grid gap-3">
      <Filters name="random-view" label={t('planner.random')} value={view} onChange={setView} values={[['simple', t('planner.randomSimple')], ['advanced', advanced]]} />
      {view === 'simple' && (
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
      )}
      {view === 'simple' && rows.filter(([, , area]) => settings.areas.includes(area)).map(([name, title]) => (
        <div key={name} className="grid gap-1">
          <span className="text-sm text-soft italic">{title}</span>
          <Filters name={`random-${name}`} label={title} value={settings[name]} onChange={(v) => setRandom({ [name]: v })} values={CHOICES[name].map((v) => [v, label[name][v] ? t(label[name][v]) : String(v)])} />
        </div>
      ))}
      {view === 'simple' ? (
        <label className="slot-check">
          <input type="checkbox" checked={settings.carbon} onChange={(e) => setRandom({ carbon: e.target.checked })} />
          <span>{t('planner.randomCarbon')}</span>
        </label>
      ) : (
        <>
          {AREAS.map((area) => {
            const name = t(`planner.category.${area}`);
            const ids = partsOf(area).map(([id]) => id);
            return (
              <fieldset key={area} className="slot-group">
                <legend className="sr-only">{name}</legend>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="subtitle" aria-hidden="true">{name}</span>
                  <span className="flex gap-1">
                    <button type="button" className="gbtn part-all" aria-label={`${name}: ${t('planner.randomAll')}`} disabled={ids.every((id) => on(area, id))} onClick={() => take(area, ids)}>{t('planner.randomAll')}</button>
                    <button type="button" className="gbtn part-all" aria-label={`${name}: ${t('planner.randomNone')}`} disabled={!ids.some((id) => on(area, id))} onClick={() => take(area, [])}>{t('planner.randomNone')}</button>
                  </span>
                </div>
                <div className="part-grid">
                  {partsOf(area).map(([id, part]) => (
                    <label key={id} className="slot-check">
                      <input type="checkbox" checked={on(area, id)} onChange={(e) => keep(area, id, e.target.checked)} />
                      <span>{part}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </>
      )}
    </div>
  );
}
