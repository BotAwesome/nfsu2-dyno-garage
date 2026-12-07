import { useEffect, useRef, useState } from 'react';
import { LANGUAGES, UNITS } from '../i18n/index.js';
import { useI18n } from '../i18n/react.js';
import Logo from './Logo.jsx';
import Modal, { autofocus } from './Modal.jsx';
import Reminder from './Reminder.jsx';
import SaveButton from './SaveButton.jsx';
import { PHONE, useMedia } from './useMedia.js';
import Glyph from './Glyph.jsx';

const PAGE_NAMES = {
  tuning: ['tune', 'expert.tuning'],
  garage: ['editor', 'garage.title'],
  telemetry: ['telemetry', 'expert.telemetry'],
  testrun: ['flag', 'expert.testrun'],
  car: ['piston', 'expert.car'],
  setups: ['layers', 'expert.setups'],
};

/** Everything that is not about one page: where to go, saving, language, units and view. */
export default function TopBar({ prefs, onPrefs, pages, page, garage }) {
  const { t } = useI18n();
  const bar = useRef(null);
  const tabs = useRef(null);
  const phone = useMedia(PHONE);
  const [settings, setSettings] = useState(false);
  // What sticks next to the bar, and to the pages at the bottom of a phone, needs their height.
  useEffect(() => {
    const names = new Map([[bar.current, '--bar'], [tabs.current, '--tabs']]);
    const watch = new ResizeObserver((entries) => {
      for (const entry of entries) document.documentElement.style.setProperty(names.get(entry.target), `${entry.borderBoxSize[0].blockSize}px`);
    });
    for (const element of names.keys()) watch.observe(element);
    return () => watch.disconnect();
  }, []);

  /** Language, units and view; with their names written above them where there is room for that. */
  const choices = (named) => {
    const field = (name, control) => (named ? <label className="grid gap-1 text-sm italic">{t(name)}{control}</label> : control);
    return (
      <>
        {field('header.version', (
          <div role="radiogroup" aria-label={t('header.version')} className="chips">
            {['original', 'revived'].map((v) => (
              <label key={v} className="chip">
                <input type="radio" className="sr-only" name="version" checked={prefs.version === v} onChange={() => onPrefs({ version: v })} />
                {t(`version.${v}`)}
              </label>
            ))}
          </div>
        ))}
        {field('header.language', (
          <select aria-label={t('header.language')} value={prefs.lang} onChange={(e) => onPrefs({ lang: e.target.value, chosen: true })}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.name}</option>)}
          </select>
        ))}
        {field('header.units', (
          <select aria-label={t('header.units')} value={prefs.units} onChange={(e) => onPrefs({ units: e.target.value })}>
            {Object.keys(UNITS).map((key) => <option key={key} value={key}>{t(`units.${key}`)}</option>)}
          </select>
        ))}
        <div role="group" aria-label={t('view.label')} className={named ? 'grid grid-cols-2 gap-1' : 'flex gap-1'}>
          {['simple', 'expert'].map((view) => (
            <button type="button" key={view} className="gbtn px-3!" aria-pressed={prefs.view === view} onClick={() => onPrefs({ view })}>{t(`view.${view}`)}</button>
          ))}
        </div>
      </>
    );
  };

  return (
    <header ref={bar} className="topbar window flex flex-wrap items-center gap-x-4 gap-y-2 max-md:gap-x-2">
      <div className="px-2 max-md:flex-1 max-md:px-1">
        <h1 className="m-0"><Logo label={t('app.title')} className="h-9 w-auto max-md:h-8" /></h1>
      </div>
      <nav ref={tabs} aria-label={t('nav.label')} className="tabs flex-auto">
        <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
          {pages.map((id) => {
            const [icon, name] = PAGE_NAMES[id];
            return (
              <li key={id}>
                <a className="navlink" href={`#${id}`} aria-current={page === id ? 'page' : undefined}>
                  <Glyph name={icon} className="icon" /> <span>{t(name)}
                    {id === 'garage' && garage.unsaved && <span className="text-amber" title={t('garage.unsaved')}> ●<span className="sr-only"> {t('garage.unsaved')}</span></span>}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <SaveButton garage={garage} />
      {phone
        ? <button type="button" className="gbtn px-3!" aria-label={t('header.settings')} aria-haspopup="dialog" onClick={() => setSettings(true)}><Glyph name="gear" /></button>
        : <div className="flex flex-wrap items-center gap-2">{choices(false)}</div>}
      {phone && settings && (
        <Modal title={t('header.settings')} onClose={() => setSettings(false)} dismissable>
          <div className="grid gap-3">{choices(true)}</div>
          <form method="dialog" className="mt-4 flex justify-end">
            <button className="gbtn gbtn-run" ref={autofocus}>{t('header.close')}</button>
          </form>
        </Modal>
      )}
      <p className="m-0 w-full text-center text-sm text-lime italic empty:hidden" role="status">{garage.message && t(...garage.message)}</p>
      {garage.reminder && <Reminder garage={garage} />}
    </header>
  );
}
