import { useEffect, useState } from 'react';
import { useI18n } from '../../i18n/react.js';
import { openCar3d } from '../../planner/game/car3d.js';
import { DECAL_PLACES } from '../../planner/model.js';
import { pickTarget } from '../../planner/pick.js';
import Glyph from '../Glyph.jsx';
import { Window } from '../kit.jsx';
import { carName } from '../names.js';
import { slotName } from '../slotName.js';
import Picker from './Picker.jsx';
import { changedItems, Changes, Plans } from './PlanBar.jsx';
import RandomPanel from './RandomPanel.jsx';
import SaveOffer from './SaveOffer.jsx';
import Stage from './Stage.jsx';
import ToSave from './ToSave.jsx';
import { createThumbs } from './thumbs.js';
import './planner.css';

const ICONS = { body: 'car', wheels: 'wheel', paint: 'paint', vinyls: 'layers', decals: 'sticker', extras: 'spark', audio: 'speaker' };

/** The car's models out of the game folder, and the small pictures made from them. */
function useCar3d(state) {
  const [loaded, setLoaded] = useState(null); // { folder, car3d, thumbs }
  const [error, setError] = useState(null);
  const { folder, carId, data } = state;
  useEffect(() => {
    let alive = true;
    let thumbs = null;
    setError(null);
    if (!folder) {
      setLoaded(null);
      return undefined;
    }
    openCar3d(folder, data, carId)
      .then((car3d) => {
        if (!alive) return;
        thumbs = createThumbs(car3d);
        setLoaded({ folder, car3d, thumbs });
      })
      .catch((found) => { if (alive) setError(found); });
    return () => {
      alive = false;
      thumbs?.close();
    };
  }, [folder, carId]);
  const ready = loaded?.folder === folder && loaded?.car3d.carId === carId ? loaded : null;
  return { car3d: ready?.car3d ?? null, thumbs: ready?.thumbs ?? null, error, fail: setError };
}

/** Which camera place the chosen item asks for. */
function focusOf(category, itemId, items) {
  const id = itemId ?? items[0]?.id ?? '';
  if (category === 'vinyls') return 'vinyls';
  // The camera looks at the place the decals go to.
  if (category === 'decals') return `decal-${(DECAL_PLACES.find((p) => id.startsWith(p.id)) ?? DECAL_PLACES[3]).id}`;
  return items.some((i) => i.id === id) ? id : items[0]?.id;
}

export default function Planner({ game, garage, state }) {
  const { t, num } = useI18n();
  const { planner, keys, original, category, car } = state;
  const { car3d, thumbs, error, fail } = useCar3d(state);
  const [compare, setCompare] = useState(false);
  const [panel, setPanel] = useState(null); // 'random' | 'plans' | 'save' | 'changes', shown in place of the choices
  useEffect(() => setCompare(false), [state.carId, keys]);
  const toggle = (name) => setPanel((p) => (p === name ? null : name));

  const found = planner.categories.find((c) => c.id === category) ?? planner.categories[0];
  const changedIn = (c) => {
    if (c.id === 'vinyls') return c.items.filter((i) => keys[i.slots[0]] !== original[i.slots[0]] || i.colours.some((x) => keys[x.slots[0]] !== original[x.slots[0]])).length;
    if (c.id === 'decals') return keys.slice(97, 153).filter((k, i) => k !== original[97 + i]).length;
    return c.items.filter((i) => i.slots.some((s) => keys[s] !== original[s])).length;
  };

  /** Jumps to the place where a change was made. */
  const show = (item) => {
    setPanel(null);
    if (item.id.startsWith('decal-')) {
      const [, place, spot] = item.id.split('-');
      return state.jump('decals', `${place}:${spot ?? 'layout'}`);
    }
    if (item.id.startsWith('vinyl')) return state.jump('vinyls', `vinyl${item.layer}:${item.index === undefined ? 'picture' : item.index}`);
    const home = planner.categories.find((c) => c.items.some((i) => i.id === item.id));
    if (home) state.jump(home.id, item.id);
  };

  /** Opens the choices of the clicked spot; answers the camera focus that goes with them. */
  const pick = (group) => {
    const target = pickTarget(planner, group, found.id, state.itemId);
    if (!target) return null;
    setPanel(null);
    state.jump(target.category, target.itemId);
    return focusOf(target.category, target.itemId, planner.categories.find((c) => c.id === target.category).items);
  };

  const undoKeys = (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.target.matches('input[type="search"], input:not([type]), textarea')) return;
    const key = event.key.toLowerCase();
    if (key === 'z') { event.preventDefault(); (event.shiftKey ? state.redo : state.undo)(); }
    if (key === 'y') { event.preventDefault(); state.redo(); }
  };

  const changes = changedItems(state).length;
  const title = {
    random: t('planner.random'),
    plans: t('planner.plans'),
    save: t('planner.toSave'),
    changes: t('planner.changes', { n: num(changes, 0) }),
  }[panel] ?? t(`planner.category.${found.id}`);
  const aside = panel
    ? <button type="button" className="round" aria-label={t('header.close')} onClick={() => setPanel(null)}><Glyph name="cross" /></button>
    : (
      <div className="flex flex-wrap items-center gap-2">
        {changes > 0 && <button type="button" className="gbtn text-sm" aria-expanded={false} onClick={() => setPanel('changes')}>{t('planner.changes', { n: num(changes, 0) })}</button>}
        <button type="button" className="gbtn text-sm" title={`${t('planner.randomHere')}: ${title}`} onClick={() => state.randomize(found.id)}><Glyph name="dice" /> {t('planner.randomHere')}</button>
      </div>
    );

  return (
    <div className="planner" onKeyDown={undoKeys}>
      <div className="plan-head window">
        <label className="plan-car">
          <span className="sr-only">{t('planner.car')}</span>
          <select value={car ? `save:${car.key}` : state.carId} onChange={(e) => state.pickCar(e.target.value)}>
            {state.saveCars.length > 0 && (
              <optgroup label={t('planner.fromSave')}>
                {state.saveCars.map((c) => <option key={c.key} value={`save:${c.key}`}>{slotName(t, c)}: {carName(game.original.cars.find((g) => g.id === c.carId))}</option>)}
              </optgroup>
            )}
            <optgroup label={t('planner.newCar')}>
              {game.original.cars.map((c) => <option key={c.id} value={c.id}>{carName(c)}</option>)}
            </optgroup>
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="gbtn plan-tool" onClick={state.undo} disabled={!state.canUndo} title={t('planner.undo')}><Glyph name="undo" /> <span>{t('planner.undo')}</span></button>
          <button type="button" className="gbtn plan-tool" onClick={state.redo} disabled={!state.canRedo} title={t('planner.redo')}><Glyph name="redo" /> <span>{t('planner.redo')}</span></button>
          <button type="button" className="gbtn plan-tool" onClick={() => state.setKeys([...original])} disabled={keys.every((k, i) => k === original[i])} title={t('planner.reset')}><Glyph name="trash" /> <span>{t('planner.reset')}</span></button>
          {/* Only the 3D car can show how it was. */}
          {car3d && !error && <button type="button" className="gbtn" aria-pressed={compare} onClick={() => setCompare((v) => !v)}>{t('planner.compare')}</button>}
          <button type="button" className="gbtn plan-tool" aria-expanded={panel === 'random'} title={t('planner.random')} onClick={() => toggle('random')}><Glyph name="dice" /> <span>{t('planner.random')}</span></button>
          <button type="button" className="gbtn plan-tool" aria-expanded={panel === 'plans'} title={t('planner.plans')} onClick={() => toggle('plans')}><Glyph name="star" /> <span>{t('planner.plans')}</span></button>
          <button type="button" className="gbtn gbtn-auto plan-tool" aria-expanded={panel === 'save'} title={t('planner.toSave')} onClick={() => toggle('save')}><Glyph name="editor" /> <span>{t('planner.toSave')}</span></button>
        </div>
        {state.notice && <p className="m-0 w-full text-center text-sm text-lime italic" role="status">{t(...state.notice)}</p>}
      </div>

      <div role="radiogroup" aria-label={t('planner.categories')} className="plan-cats window">
        {planner.categories.map((c) => {
          const n = changedIn(c);
          return (
            <label key={c.id} className="plan-cat" title={t(`planner.category.${c.id}`)}>
              <input type="radio" className="sr-only" name="planner-category" checked={c === found} onClick={() => setPanel(null)} onChange={() => state.setCategory(c.id)} />
              <Glyph name={ICONS[c.id]} />
              <span className="plan-cat-name">{t(`planner.category.${c.id}`)}</span>
              {n > 0 && <span className="plan-count"><span aria-hidden="true">{num(n, 0)}</span><span className="sr-only">{t('planner.changes', { n: num(n, 0) })}</span></span>}
            </label>
          );
        })}
      </div>

      <div className="plan-stage">
        <Stage state={state} car3d={car3d} keys={compare ? original : keys} focus={focusOf(state.category, state.itemId, found.items)} error={error} onPick={pick} onFail={fail} />
      </div>

      <div className="plan-picker">
        <Window title={title} aside={aside}>
          {/* The only part of the page that scrolls; another category starts at its top. */}
          <div className="plan-scroll" key={panel ?? found.id}>
            {panel === 'random' && <RandomPanel state={state} />}
            {panel === 'plans' && <Plans state={state} game={game} />}
            {panel === 'save' && <ToSave state={state} game={game} garage={garage} />}
            {panel === 'changes' && <Changes state={state} onShow={show} />}
            {!panel && (
              <Picker
                key={`${state.carId} ${found.id} ${state.thrown}`}
                category={found.id}
                planner={planner}
                keys={keys}
                original={original}
                thumbs={thumbs}
                itemId={state.itemId}
                onItem={state.setItemId}
                onKeys={state.setKeys}
              />
            )}
          </div>
          {panel === 'random' && <button type="button" className="gbtn gbtn-run gbtn-big plan-roll" disabled={!state.random.areas.length} onClick={() => state.randomize()}><Glyph name="dice" /> {t('planner.randomHere')}</button>}
        </Window>
      </div>
      {state.offerSave && <SaveOffer garage={garage} onEnd={state.endOffer} />}
    </div>
  );
}
