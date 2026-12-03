import { useEffect, useMemo, useState } from 'react';
import { analyze, signature, snapshot } from './analyze.js';
import game from './data/game.json';
import { createI18n, LANGUAGES, UNITS } from './i18n/index.js';
import { I18nContext, useI18n } from './i18n/react.js';
import { emptyTune } from './physics/tuning.js';
import { defaultConfig, loadPrefs, loadStore, savePrefs, saveStore, setupKey, withSetup } from './state.js';
import AutoTune from './ui/AutoTune.jsx';
import CarSelect from './ui/CarSelect.jsx';
import DynoGraph from './ui/DynoGraph.jsx';
import DynoResults from './ui/DynoResults.jsx';
import MyGarage from './ui/MyGarage.jsx';
import CarData from './ui/expert/CarData.jsx';
import Setups from './ui/expert/Setups.jsx';
import Telemetry from './ui/expert/Telemetry.jsx';
import TestRun from './ui/expert/TestRun.jsx';
import Tuning from './ui/expert/Tuning.jsx';
import { Tabs, TabPanel, Window } from './ui/kit.jsx';
import QuickTune from './ui/QuickTune.jsx';
import { useGarage } from './ui/useGarage.js';
import { usePlayback } from './ui/usePlayback.js';

const SECTIONS = ['tuning', 'telemetry', 'testrun', 'car', 'setups'];

function Header({ prefs, onPrefs }) {
  const { t } = useI18n();
  return (
    <header className="window mb-3 flex flex-wrap items-center justify-between gap-3">
      <div className="px-2">
        <h1 className="title m-0 text-3xl">{t('app.title')}</h1>
        <p className="m-0 text-sm text-soft italic">{t('app.subtitle')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={t('header.language')} value={prefs.lang} onChange={(e) => onPrefs({ lang: e.target.value })}>
          {LANGUAGES.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.name}</option>)}
        </select>
        <select aria-label={t('header.units')} value={prefs.units} onChange={(e) => onPrefs({ units: e.target.value })}>
          {Object.keys(UNITS).map((key) => <option key={key} value={key}>{t(`units.${key}`)}</option>)}
        </select>
        <div role="group" aria-label={t('view.label')} className="flex gap-1">
          {['simple', 'expert'].map((view) => (
            <button type="button" key={view} className="gbtn" aria-pressed={prefs.view === view} onClick={() => onPrefs({ view })}>{t(`view.${view}`)}</button>
          ))}
        </div>
      </div>
    </header>
  );
}

function Garage({ prefs, onPrefs }) {
  const { t } = useI18n();
  const [store, setStore] = useState(() => loadStore(game));
  const [stored, setStored] = useState(true);
  const [history, setHistory] = useState({});
  const [dynoRun, setDynoRun] = useState(null);
  const [testRuns, setTestRuns] = useState([]);
  const [result, setResult] = useState(null);
  const [section, setSection] = useState('tuning');
  const garage = useGarage(game);
  // While a car from the savegame is edited it replaces the free setup, which stays untouched.
  const editing = garage.edit;
  const config = editing ? editing.config : store.current;
  const expert = prefs.view === 'expert';
  const analysis = useMemo(() => analyze(game, config), [config]);

  useEffect(() => setStored(saveStore(store)), [store]);

  const origin = editing ? `${editing.path}|${editing.car.key}|` : '';
  const historyKey = `${origin}${config.carId}|${config.dataset}`;
  const runs = history[historyKey];
  const progress = usePlayback(dynoRun?.key === historyKey ? dynoRun.id : null);
  const running = progress < 1;

  /** Sets the active setup and files it under car+race type. */
  const apply = (next) => {
    if (editing) return garage.update(next);
    setStore((s) => {
      const current = typeof next === 'function' ? next(s.current) : next;
      return { current, setups: withSetup(s.setups, current) };
    });
  };
  const change = (patch) => apply((c) => ({ ...c, ...patch }));
  const tune = (update) => apply((c) => ({ ...c, tune: update(c.tune) }));
  const switchCar = (carId) => {
    garage.leave();
    setStore((s) => ({ ...s, current: s.setups[setupKey({ ...s.current, carId })] ?? { ...s.current, carId, tune: emptyTune() } }));
  };
  const switchMode = (mode) => {
    if (editing) return garage.switchMode(mode);
    setStore((s) => ({ ...s, current: s.setups[setupKey({ ...s.current, mode })] ?? { ...s.current, mode } }));
  };

  /** Adds dyno runs to the history: first run stays, current moves to previous. */
  const record = (...configs) => {
    const key = `${origin}${configs[0].carId}|${configs[0].dataset}`;
    setHistory((all) => {
      let entry = all[key];
      for (const c of configs) {
        if (entry && entry.current.signature === signature(c)) continue;
        const run = snapshot(game, c);
        entry = entry ? { first: entry.first, previous: entry.current, current: run } : { first: run, previous: null, current: run };
      }
      return { ...all, [key]: entry };
    });
    setDynoRun({ key, id: performance.now() });
  };
  const runDyno = () => {
    // The same setup again is still a new run.
    const key = historyKey;
    const run = snapshot(game, config);
    setHistory((all) => {
      const entry = all[key];
      return { ...all, [key]: entry ? { first: entry.first, previous: entry.current, current: run } : { first: run, previous: null, current: run } };
    });
    setDynoRun({ key, id: performance.now() });
  };

  const load = (setup) => {
    garage.leave();
    setStore((s) => ({ ...s, current: setup }));
  };
  const importAll = (current, imported) => {
    garage.leave();
    setStore((s) => ({ current, setups: withSetup({ ...s.setups, ...imported }, current) }));
  };
  const remove = (key) =>
    setStore((s) => {
      const setups = { ...s.setups };
      delete setups[key];
      const current = key === setupKey(s.current) ? { ...defaultConfig(s.current.carId), dataset: s.current.dataset, mode: s.current.mode } : s.current;
      return { current, setups };
    });

  const dyno = (
    <Window title={t('dyno.title')}>
      <div className="grid gap-2">
        <div className="sheet">
          <DynoGraph analysis={analysis} previousCurve={runs?.previous?.curve} progress={progress} />
        </div>
        <button type="button" className={`gbtn gbtn-big gbtn-run ${running ? 'pulse' : ''}`} onClick={runDyno} disabled={running}>▶ {running ? t('dyno.running') : t('dyno.run')}</button>
        <AutoTune
          game={game}
          config={config}
          expert={expert}
          result={result}
          onResult={setResult}
          onTuned={(before, after) => { record(before, after); apply(after); }}
          onUndo={apply}
          onAddParts={() => change({ levels: new Array(10).fill(3), parts: undefined })}
        />
      </div>
    </Window>
  );
  const results = <DynoResults history={runs} running={running} stale={!!runs && !running && runs.current.signature !== signature(config)} />;

  const sections = {
    tuning: <Tuning analysis={analysis} onTune={tune} />,
    telemetry: <Telemetry analysis={analysis} />,
    testrun: <TestRun analysis={analysis} runs={testRuns} onRuns={setTestRuns} />,
    car: <CarData game={game} config={config} editing={!!editing} onChange={change} />,
    setups: <Setups game={game} config={config} setups={store.setups} stored={stored} onLoad={load} onImport={importAll} onDelete={remove} />,
  };

  return (
    <main className={`mx-auto p-2 sm:p-4 ${expert ? 'max-w-[100rem]' : 'max-w-6xl'}`}>
      <Header prefs={prefs} onPrefs={onPrefs} />
      <div className="grid gap-3">
        <MyGarage game={game} garage={garage} />
        <CarSelect game={game} config={config} onChange={change} onCar={switchCar} onMode={switchMode} />
        {expert ? (
          <div className="grid items-start gap-3 xl:grid-cols-2">
            <div className="grid min-w-0 gap-3">{dyno}{results}</div>
            <div className="grid min-w-0 gap-3">
              <div className="window">
                <Tabs idPrefix="expert" label={t('expert.tabs')} value={section} onChange={setSection} tabs={SECTIONS.map((id) => ({ id, label: t(`expert.${id}`) }))} />
              </div>
              <TabPanel idPrefix="expert" id={section}>
                <div className="grid gap-3">{sections[section]}</div>
              </TabPanel>
            </div>
          </div>
        ) : (
          <>
            <div className="grid items-start gap-3 lg:grid-cols-2">{dyno}{results}</div>
            <QuickTune analysis={analysis} onTune={tune} />
          </>
        )}
      </div>
      <footer className="px-2 py-4 text-center text-xs text-soft italic">{t('footer.source')}</footer>
    </main>
  );
}

export default function App() {
  const [prefs, setPrefs] = useState(loadPrefs);
  const i18n = useMemo(() => createI18n(prefs.lang, prefs.units), [prefs.lang, prefs.units]);

  useEffect(() => {
    savePrefs(prefs);
    document.documentElement.lang = prefs.lang;
  }, [prefs]);

  return (
    <I18nContext value={i18n}>
      <Garage prefs={prefs} onPrefs={(patch) => setPrefs((p) => ({ ...p, ...patch }))} />
    </I18nContext>
  );
}
