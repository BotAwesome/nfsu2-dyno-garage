import { useCallback, useEffect, useMemo, useState } from 'react';
import { analyze, signature, snapshot } from './analyze.js';
import { copyTunes, freeSources } from './copytune.js';
import game from './data/game.json';
import { createI18n } from './i18n/index.js';
import { I18nContext, useI18n } from './i18n/react.js';
import { MODES } from './physics/model.js';
import { emptyTune } from './physics/tuning.js';
import { compareSetups, compareWithDefault, editTunes } from './save/garage.js';
import { defaultConfig, loadPrefs, loadStore, savePrefs, saveStore, setupKey, withSetup } from './state.js';
import { fileTunes, onScreen, restoreCar, storedTunes } from './sweep.js';
import AutoTune from './ui/AutoTune.jsx';
import CarSelect from './ui/CarSelect.jsx';
import CopyTune from './ui/CopyTune.jsx';
import DynoGraph from './ui/DynoGraph.jsx';
import DynoResults from './ui/DynoResults.jsx';
import ModeBar from './ui/ModeBar.jsx';
import MyGarage from './ui/MyGarage.jsx';
import CarData from './ui/expert/CarData.jsx';
import Compare from './ui/expert/Compare.jsx';
import Setups from './ui/expert/Setups.jsx';
import Telemetry from './ui/expert/Telemetry.jsx';
import TestRun from './ui/expert/TestRun.jsx';
import Tuning from './ui/expert/Tuning.jsx';
import { Window } from './ui/kit.jsx';
import QuickTune from './ui/QuickTune.jsx';
import TopBar from './ui/TopBar.jsx';
import VersionAsk from './ui/VersionAsk.jsx';
import { VersionContext } from './ui/version.js';
import Welcome from './ui/Welcome.jsx';
import Transfer from './ui/Transfer.jsx';
import { useGarage } from './ui/useGarage.js';
import { PHONE, useMedia } from './ui/useMedia.js';
import { usePage } from './ui/usePage.js';
import { usePlayback } from './ui/usePlayback.js';
import Glyph from './ui/Glyph.jsx';

const PAGES = {
  simple: ['tuning', 'garage'],
  expert: ['tuning', 'garage', 'telemetry', 'testrun', 'car', 'setups'],
};

function Garage({ prefs, onPrefs }) {
  const { t } = useI18n();
  const [store, setStore] = useState(() => loadStore(game));
  const [stored, setStored] = useState(true);
  const [history, setHistory] = useState({});
  const [dynoRun, setDynoRun] = useState(null);
  const [testRuns, setTestRuns] = useState([]);
  const [result, setResult] = useState(null);
  const [sweep, setSweep] = useState(null); // all race types tuned at once: { owner, runs, before }
  const [copied, setCopied] = useState(null); // tuning taken over from another car: { owner, after, before, … }
  const [dock, setDock] = useState(null); // bottom of a phone screen, for the main buttons
  const phone = useMedia(PHONE);
  const garage = useGarage(game);
  // A backup of nfsu2.xyz means the player is on Revived: switch there, whatever was chosen.
  const web = !!garage.file?.save.web;
  useEffect(() => {
    if (web) onPrefs({ version: 'revived' });
  }, [web, onPrefs]);
  // While a car from the savegame is edited it replaces the free setup, which stays untouched.
  const editing = garage.edit;
  const config = editing ? editing.config : store.current;
  const expert = prefs.view === 'expert';
  const pages = PAGES[prefs.view];
  const page = usePage(pages);
  const analysis = useMemo(() => analyze(game, config), [config]);
  const comparison = useMemo(() => (editing ? compareSetups(game, garage.datasetName, editing) : compareWithDefault(config)), [config, editing]);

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

  const startTunes = () => (editing ? editTunes(editing) : storedTunes(store.setups, config));
  const applyAll = (base, runs) => {
    const tunes = Object.fromEntries(MODES.map((mode) => [mode, runs[mode].after.tune]));
    if (editing) garage.setTunes(tunes);
    else setStore((s) => fileTunes(s, base, tunes));
    record(runs[base.mode].before, runs[base.mode].after);
    setResult(null);
    setSweep({ owner: origin, runs, before: editing ? editTunes(editing) : store });
  };
  const undoAll = () => {
    if (editing) garage.setTunes(sweep.before);
    else setStore((s) => restoreCar(s, sweep.before));
    setSweep(null);
  };

  // Cars to take a tuning from: those of the opened savegame, then those tuned without one.
  const tuningSources = () => [...garage.carTunes(), ...freeSources(store.setups).filter((s) => editing || s.carId !== config.carId)];
  const copyFrom = (source, modes) => {
    const { tunes, taken, skipped } = copyTunes(game, config, startTunes(), source.tunes, modes);
    const after = { ...config, tune: tunes[config.mode] };
    const before = editing ? editTunes(editing) : store;
    if (editing) garage.setTunes(tunes);
    else if (taken.length === 1 && taken[0] === config.mode) apply(after);
    else setStore((s) => fileTunes(s, config, tunes));
    record(config, after);
    setResult(null);
    setSweep(null);
    setCopied({ owner: origin, after: signature(after), before, carId: source.carId, skipped });
  };
  const undoCopy = () => {
    if (editing) garage.setTunes(copied.before);
    else setStore((s) => restoreCar(s, copied.before));
    setCopied(null);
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
        <AutoTune
          game={game}
          config={config}
          owner={origin}
          lead={<button type="button" className={`gbtn gbtn-big gbtn-run px-2 text-base @md:text-lg ${running ? 'pulse' : ''}`} onClick={runDyno} disabled={running}><Glyph name="play" /> {running ? t('dyno.running') : t('dyno.run')}</button>}
          result={result}
          onResult={setResult}
          onTuned={(before, after) => { record(before, after); apply(after); setSweep(null); }}
          onUndo={apply}
          onAddParts={() => change({ levels: new Array(10).fill(3), parts: undefined })}
          startTunes={startTunes}
          sweep={sweep}
          onSweep={applyAll}
          onUndoSweep={undoAll}
          dock={dock}
        />
      </div>
    </Window>
  );
  const results = <DynoResults history={runs} running={running} stale={!!runs && !running && runs.current.signature !== signature(config)} />;

  const transfer = comparison && (
    <Transfer key={origin + config.carId} game={game} from={comparison.from} to={comparison.to} saved={!!editing} metric={prefs.units !== 'imperial'} />
  );

  const { compared, swept } = onScreen(result, sweep, origin, config);

  const copy = (
    <CopyTune
      game={game}
      config={config}
      sources={tuningSources}
      copied={copied && copied.owner === origin && copied.after === signature(config) ? copied : null}
      onCopy={copyFrom}
      onUndo={undoCopy}
    />
  );

  // The dyno, its results and the sliders side by side, as far as the screen is wide enough. The
  // expert sliders need more room: below very wide screens dyno and results share a column there.
  const tuning = (
    <>
      {expert ? (
        <div className="grid grid-cols-1 items-start gap-3 @3xl:grid-cols-2 @min-[90rem]:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1.25fr)]">
          <div className="grid gap-3 @min-[90rem]:contents">
            {/* With the list of all race types the dyno is too tall to stay in view. */}
            <div className={swept ? undefined : 'stick'}>{dyno}</div>
            <div className="stick">{results}</div>
          </div>
          <div className="grid gap-3"><Tuning analysis={analysis} onTune={tune} extra={copy} /></div>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-3 @3xl:grid-cols-2 @min-[68rem]:grid-cols-3">
          <div>{dyno}</div>
          <div>{results}</div>
          <div className="grid gap-3 @3xl:col-span-2 @min-[68rem]:col-span-1"><QuickTune analysis={analysis} onTune={tune} extra={copy} /></div>
        </div>
      )}
      {expert && compared && <div className="window"><Compare game={game} result={compared} /></div>}
      {transfer}
    </>
  );

  const content = {
    tuning: () => tuning,
    garage: () => <div className={garage.file ? 'grid' : 'mx-auto grid w-full max-w-3xl'}><MyGarage game={game} garage={garage} /></div>,
    telemetry: () => <Telemetry analysis={analysis} />,
    testrun: () => <TestRun analysis={analysis} runs={testRuns} onRuns={setTestRuns} />,
    car: () => <CarData game={game} config={config} editing={!!editing} onChange={change} />,
    setups: () => <Setups game={game} config={config} setups={store.setups} stored={stored} onLoad={load} onImport={importAll} onDelete={remove} />,
  };
  // The garage chooses its own car.
  const beside = page !== 'garage';

  return (
    <div className="page mx-auto max-w-[120rem]">
      <TopBar prefs={prefs} onPrefs={onPrefs} pages={pages} page={page} garage={garage} />
      <div className={`page-body mt-3 grid grid-cols-1 items-start gap-3 ${beside ? 'xl:grid-cols-[20rem_minmax(0,1fr)] min-[112rem]:grid-cols-[22rem_minmax(0,1fr)]' : ''}`}>
        {beside && (
          <div className="side">
            <CarSelect game={game} config={config} fromSave={!!editing} onChange={change} onCar={switchCar} />
          </div>
        )}
        <main className="@container grid min-w-0 gap-3">
          {beside && <ModeBar mode={config.mode} onMode={switchMode} />}
          {content[page]()}
        </main>
      </div>
      <footer className="px-2 py-4 text-center text-xs text-soft italic">{t('footer.source')}</footer>
      {/* Outside every window: their blur would hold a fixed bar inside them. */}
      {phone && page === 'tuning' && <div className="dock" ref={setDock} />}
      {prefs.version ? <Welcome /> : <VersionAsk onPick={(version) => onPrefs({ version })} />}
    </div>
  );
}

export default function App() {
  const [prefs, setPrefs] = useState(loadPrefs);
  const onPrefs = useCallback((patch) => setPrefs((p) => ({ ...p, ...patch })), []);
  const i18n = useMemo(() => createI18n(prefs.lang, prefs.units), [prefs.lang, prefs.units]);

  useEffect(() => {
    savePrefs(prefs);
    document.documentElement.lang = prefs.lang;
  }, [prefs]);

  return (
    <I18nContext value={i18n}>
      <VersionContext value={prefs.version ?? 'revived'}>
        <Garage prefs={prefs} onPrefs={onPrefs} />
      </VersionContext>
    </I18nContext>
  );
}
