import { useId, useRef, useState } from 'react';
import { useI18n } from '../i18n/react.js';
import Glyph from './Glyph.jsx';

export function Window({ title, aside, children, label }) {
  return (
    <section className="window" aria-label={label ?? title}>
      {(title || aside) && (
        <header>
          <h2 className="title">{title}</h2>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

export function Tag({ kind }) {
  const { t } = useI18n();
  return <span className={`tag tag-${kind}`} title={t(`tagHint.${kind}`)}>{t(`tag.${kind}`)}</span>;
}

const percent = (v, min, max) => `${((v - min) / (max - min || 1)) * 100}%`;
const clampTo = (v, min, max) => Math.min(max, Math.max(min, v));

/** A slider row as in the tuning menu: label, value, minus, track, plus, end labels and a tip. */
export function RangeRow({ label, readout, value, min, max, step = 0.01, onChange, low, high, tip, locked }) {
  const { t } = useI18n();
  const id = useId();
  const [showTip, setShowTip] = useState(false);
  const shown = clampTo(value ?? 0, min ?? -1, max ?? 1);
  const nudge = (direction) => onChange(clampTo(Math.round((shown + direction * 0.05) * 100) / 100, min, max));

  return (
    <div className="cell grid gap-1 px-3 py-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor={id} className="font-semibold italic">{label}</label>
        <output htmlFor={id} className="font-semibold text-lime italic tabular-nums">{readout}</output>
      </div>
      {locked ? (
        <p className="m-0 text-sm text-soft italic"><Glyph name="lock" /> {locked}</p>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <button type="button" className="round" aria-label={t('quick.decrease', { label })} onClick={() => nudge(-1)} disabled={shown <= min}>−</button>
            <input
              id={id}
              type="range"
              min={min}
              max={max}
              step={step}
              value={shown}
              aria-valuetext={String(readout)}
              style={{ '--fill': percent(shown, min, max) }}
              onChange={(e) => onChange(Number(e.target.value))}
            />
            <button type="button" className="round" aria-label={t('quick.increase', { label })} onClick={() => nudge(1)} disabled={shown >= max}>+</button>
          </div>
          {(low || high || tip) && (
            <div className="flex items-center justify-between gap-2 px-11 text-xs text-soft italic">
              <span>{low}</span>
              {tip && <button type="button" className="cursor-pointer border-0 bg-transparent p-1 text-xs text-white italic underline" aria-expanded={showTip} onClick={() => setShowTip((v) => !v)}>{t('quick.tip')}</button>}
              <span>{high}</span>
            </div>
          )}
          {tip && showTip && <p className="m-0 text-center text-sm text-lime italic">{tip}</p>}
        </>
      )}
    </div>
  );
}

export function VBar({ label, readout, value, min, max, onChange }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      <output htmlFor={id} className="text-xs font-semibold text-lime italic tabular-nums">{readout}</output>
      <input
        id={id}
        className="vbar"
        type="range"
        min={min}
        max={max}
        step={0.01}
        value={value}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuetext={String(readout)}
        style={{ '--fill': percent(value, min, max) }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="text-[0.65rem] text-soft italic">{label}</span>
    </div>
  );
}

/** Tab list with arrow key support; the caller renders the selected panel. */
export function Tabs({ tabs, value, onChange, label, idPrefix }) {
  const list = useRef(null);
  const onKeyDown = (event) => {
    const index = tabs.findIndex((tab) => tab.id === value);
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    onChange(tab.id);
    const button = list.current.querySelector(`[data-tab="${tab.id}"]`);
    button.focus();
    button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  return (
    <div ref={list} className="tablist" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((tab) => (
        <button
          type="button"
          role="tab"
          className="tab"
          key={tab.id}
          id={`${idPrefix}-${tab.id}`}
          data-tab={tab.id}
          aria-selected={tab.id === value}
          tabIndex={tab.id === value ? 0 : -1}
          onClick={() => onChange(tab.id)}
        >
          {tab.icon}
          <span>{tab.label}</span>
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ idPrefix, id, children }) {
  return (
    <div role="tabpanel" aria-labelledby={`${idPrefix}-${id}`} tabIndex={0}>
      {children}
    </div>
  );
}
