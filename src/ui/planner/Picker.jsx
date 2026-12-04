import { useState } from 'react';
import { useI18n } from '../../i18n/react.js';
import { DECAL_PLACES } from '../../planner/model.js';
import { randomPart, randomPlace } from '../../planner/random.js';
import Glyph from '../Glyph.jsx';
import { itemLabel, optionLabel } from './names.js';
import Options, { Filters, swatch } from './Options.jsx';

/** One item of the category as a button that shows what is on the car. */
function ItemChip({ planner, keys, original, item, selected, onSelect, label }) {
  const { t } = useI18n();
  const current = planner.current(item, keys);
  const changed = item.slots.some((slot) => keys[slot] !== original[slot]);
  return (
    <label className="item-chip" data-changed={changed || undefined}>
      <input type="radio" className="sr-only" name="planner-item" checked={selected} onChange={() => onSelect(item.id)} />
      <span className="item-name">{label ?? itemLabel(t, item)}</span>
      <span className="item-value">
        {current?.rgb && <span className="dot" style={{ '--colour': swatch(current.rgb) }} />}
        {optionLabel(t, planner, item, current)}
      </span>
    </label>
  );
}

function Head({ planner, keys, item, original, onKeys, onRoll, title }) {
  const { t } = useI18n();
  const changed = item.slots.some((slot) => keys[slot] !== original[slot]);
  const reset = () => {
    if (item.id === 'widebody') return onKeys(planner.choose(item, keys, original[item.slots[0]]));
    const next = [...keys];
    for (const slot of item.slots) next[slot] = original[slot];
    onKeys(next);
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="subtitle m-0">{title ?? itemLabel(t, item)} <span className="text-base text-white">· {optionLabel(t, planner, item, planner.current(item, keys))}</span></h2>
      <div className="flex items-center gap-2">
        <button type="button" className="round" aria-label={t('planner.randomOne', { what: title ?? itemLabel(t, item) })} title={t('planner.randomHere')} disabled={planner.options(item).length < 2} onClick={() => onRoll(randomPart(planner, keys, item))}><Glyph name="dice" /></button>
        <button type="button" className="gbtn text-sm" disabled={!changed} onClick={reset}><Glyph name="undo" /> {t('planner.resetItem')}</button>
      </div>
    </div>
  );
}

/** The items of a plain category and the choices of the selected one. */
function Items({ items, planner, keys, original, thumbs, itemId, onItem, onKeys, onRoll, rolls, name }) {
  const item = items.find((i) => i.id === itemId) ?? items[0];
  const wide = planner.kitOf(keys) > 0;
  const { t } = useI18n();
  return (
    <div className="grid gap-3">
      <div role="radiogroup" aria-label={name} className="items">
        {items.map((i) => <ItemChip key={i.id} planner={planner} keys={keys} original={original} item={i} selected={i === item} onSelect={onItem} />)}
      </div>
      <Head planner={planner} keys={keys} item={item} original={original} onKeys={onKeys} onRoll={onRoll} />
      {wide && item.narrow && <p className="m-0 text-sm text-amber italic">{t('planner.wideHides')}</p>}
      {['engine', 'hud', 'doorStyle', 'hydraulics', 'nosPurge', 'neonFrame'].includes(item.id) || item.id.startsWith('audio') || item.id.startsWith('hud')
        ? <p className="m-0 text-sm text-soft italic">{t('planner.notShown')}</p>
        : null}
      <Options key={`${item.id} ${rolls}`} planner={planner} keys={keys} item={item} thumbs={thumbs} onChoose={(key) => onKeys(planner.choose(item, keys, key))} />
    </div>
  );
}

/** The four vinyl layers: which one is on top, its picture and its three colours. */
function Vinyls({ layers, planner, keys, original, thumbs, itemId, onItem, onKeys, onRoll, rolls }) {
  const { t } = useI18n();
  const [layerId, part = 'picture'] = (itemId ?? 'vinyl0').split(':');
  const layer = layers.find((l) => l.id === layerId) ?? layers[0];
  const item = part === 'picture' ? layer : layer.colours[Number(part)];
  const swap = (from, to) => {
    onKeys(planner.swapLayers(keys, from, to));
    onItem(`vinyl${to}:${part}`);
  };
  const clear = (l) => onKeys(planner.choose(l, keys, 0));

  return (
    <div className="grid gap-3">
      <ol className="layers">
        {[...layers].reverse().map((l) => {
          const current = planner.current(l, keys);
          return (
            <li key={l.id} data-selected={l === layer || undefined}>
              <label>
                <input type="radio" className="sr-only" name="planner-layer" checked={l === layer} onChange={() => onItem(`${l.id}:picture`)} />
                <span className="item-name">{itemLabel(t, l)}</span>
                <span className="item-value">
                  {current?.texture && l.colours.map((c) => <span key={c.id} className="dot" style={{ '--colour': swatch(planner.current(c, keys)?.rgb) }} />)}
                  {optionLabel(t, planner, l, current)}
                </span>
              </label>
              <button type="button" className="round" aria-label={t('planner.randomOne', { what: itemLabel(t, l) })} title={t('planner.randomHere')} onClick={() => onRoll(randomPart(planner, keys, l))}><Glyph name="dice" /></button>
              <button type="button" className="round" aria-label={`${itemLabel(t, l)}: ${t('planner.up')}`} disabled={l.layer === layers.length - 1} onClick={() => swap(l.layer, l.layer + 1)}><Glyph name="up" /></button>
              <button type="button" className="round" aria-label={`${itemLabel(t, l)}: ${t('planner.down')}`} disabled={l.layer === 0} onClick={() => swap(l.layer, l.layer - 1)}><Glyph name="down" /></button>
              <button type="button" className="round" aria-label={`${itemLabel(t, l)}: ${t('planner.remove')}`} disabled={!keys[l.slots[0]]} onClick={() => clear(l)}><Glyph name="cross" /></button>
            </li>
          );
        })}
      </ol>
      <Filters
        name="planner-vinyl-part"
        label={itemLabel(t, layer)}
        value={part}
        onChange={(p) => onItem(`${layer.id}:${p}`)}
        values={[['picture', t('planner.picture')], ...layer.colours.map((c, i) => [String(i), (
          <span key={c.id} className="inline-flex items-center gap-1.5"><span className="dot" style={{ '--colour': swatch(planner.current(c, keys)?.rgb) }} />{t('planner.layerColour', { n: i + 1 })}</span>
        )])]}
      />
      <Head planner={planner} keys={keys} item={item} original={original} onKeys={onKeys} onRoll={onRoll} title={`${itemLabel(t, layer)}${item === layer ? '' : ` · ${itemLabel(t, item)}`}`} />
      <Options key={`${item.id} ${rolls}`} planner={planner} keys={keys} item={item} thumbs={thumbs} onChoose={(key) => onKeys(planner.choose(item, keys, key))} />
    </div>
  );
}

/** Decals: where, which layout, which position, which brand. */
function Decals({ planner, keys, original, thumbs, itemId, onItem, onKeys, onRoll, rolls }) {
  const { t } = useI18n();
  const [placeId, spot = '0'] = (itemId ?? 'doorLeft').split(':');
  const place = DECAL_PLACES.find((p) => p.id === placeId) ?? DECAL_PLACES[3];
  const { layout, positions } = planner.decalPlace(place, keys);
  const layouts = planner.options(layout);
  const item = spot === 'layout' ? layout : positions[Math.min(Number(spot), positions.length - 1)] ?? layout;
  const empty = (p, button) => {
    // The cross is spent with the decal: its position takes the keyboard.
    button.closest('.spot').querySelector('input').focus();
    onKeys(planner.choose(p, keys, 0));
  };

  return (
    <div className="grid gap-3">
      {!thumbs && <p className="m-0 text-sm text-soft italic">{t('planner.decalsHidden')}</p>}
      <Filters name="planner-place" label={t('planner.category.decals')} value={place.id} onChange={onItem} values={DECAL_PLACES.map((p) => [p.id, t(`planner.place.${p.id}`)])} />
      <div role="radiogroup" aria-label={t(`planner.place.${place.id}`)} className="items">
        {layouts.length > 1 && <ItemChip planner={planner} keys={keys} original={original} item={layout} selected={item === layout} onSelect={() => onItem(`${place.id}:layout`)} label={t('planner.layout')} />}
        {positions.map((p) => (
          <div key={p.id} className="spot">
            <ItemChip planner={planner} keys={keys} original={original} item={p} selected={item.id === p.id} onSelect={() => onItem(`${place.id}:${p.index}`)} label={t('planner.spot', { n: p.index + 1 })} />
            <div className="spot-tools">
              <button type="button" className="round" aria-label={t('planner.randomOne', { what: t('planner.spot', { n: p.index + 1 }) })} title={t('planner.randomHere')} onClick={() => onRoll(randomPart(planner, keys, p))}><Glyph name="dice" /></button>
              <button type="button" className="round" aria-label={`${t('planner.spot', { n: p.index + 1 })}: ${t('planner.remove')}`} title={t('planner.remove')} disabled={!keys[p.slots[0]]} onClick={(e) => empty(p, e.currentTarget)}><Glyph name="cross" /></button>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="gbtn text-sm" onClick={() => onRoll(randomPlace(planner, keys, place))}><Glyph name="dice" /> {t('planner.randomOne', { what: t(`planner.place.${place.id}`) })}</button>
        <button type="button" className="gbtn text-sm" disabled={!planner.hasDecals(keys)} onClick={() => onKeys(planner.clearDecals(keys))}><Glyph name="trash" /> {t('planner.clearDecals')}</button>
      </div>
      <Head planner={planner} keys={keys} item={item} original={original} onKeys={onKeys} onRoll={onRoll} />
      <Options key={`${item.id} ${rolls}`} planner={planner} keys={keys} item={item} thumbs={item === layout ? undefined : thumbs} onChoose={(key) => onKeys(planner.choose(item, keys, key))} />
    </div>
  );
}

export default function Picker({ category, planner, keys, original, thumbs, itemId, onItem, onKeys }) {
  const { t } = useI18n();
  // After a throw the list of choices starts over, so the thrown one is in view; the buttons stay.
  const [rolls, setRolls] = useState(0);
  const onRoll = (next) => {
    onKeys(next);
    setRolls((n) => n + 1);
  };
  const shared = { planner, keys, original, thumbs, itemId, onItem, onKeys, onRoll, rolls };
  const found = planner.categories.find((c) => c.id === category) ?? planner.categories[0];
  if (found.id === 'vinyls') return <Vinyls layers={found.items} {...shared} />;
  if (found.id === 'decals') return <Decals {...shared} />;
  return <Items items={found.items} name={t(`planner.category.${found.id}`)} {...shared} />;
}
