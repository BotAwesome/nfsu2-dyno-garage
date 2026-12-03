import { useState } from 'react';
import { analyze } from '../analyze.js';
import { optimize } from '../physics/optimizer.js';
import { useI18n } from '../i18n/react.js';
import { setupKey } from '../state.js';
import Compare from './expert/Compare.jsx';

/** One friendly sentence about what got better, based on the goal of the race type. */
function summary(game, result) {
  const a = analyze(game, result.before);
  const b = analyze(game, result.after);
  const mode = result.after.mode;
  if (mode === 'drift') {
    return b.t.driftScore > a.t.driftScore ? ['auto.done.drift', { a: a.t.driftScore, b: b.t.driftScore }] : ['auto.done.balance'];
  }
  const gain = mode === 'streetx' ? a.t.t40160 - b.t.t40160 : a.t.track.time - b.t.track.time;
  return gain > 0.005 ? [`auto.done.${mode}`, { v: gain }] : ['auto.done.balance'];
}

export default function AutoTune({ game, config, expert, result, onResult, onTuned, onUndo, onAddParts }) {
  const { t, num } = useI18n();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const current = result && result.after.carId === config.carId && setupKey(result.after) === setupKey(config) ? result : null;
  const noteVisible = note && note.key === setupKey(config) ? note : null;

  const run = () => {
    setBusy(true);
    setNote(null);
    // A short pause lets the browser draw the busy state.
    setTimeout(() => {
      try {
        const found = optimize(game, config);
        if (!found.variables) setNote({ key: setupKey(config), type: 'needParts' });
        else if (found.bestCost >= found.startCost - 1e-6) setNote({ key: setupKey(config), type: 'none' });
        else {
          const after = { ...config, tune: found.tune };
          const next = { before: config, after, evals: found.evals, ms: found.ms };
          onResult({ ...next, message: summary(game, next) });
          onTuned(config, after);
        }
      } catch (error) {
        setNote({ key: setupKey(config), type: 'error', detail: error.message });
      } finally {
        setBusy(false);
      }
    }, 30);
  };

  const message = () => {
    const [key, vars] = current.message;
    return t(key, vars && { ...vars, v: vars.v === undefined ? undefined : num(vars.v, 2) });
  };

  return (
    <div className="grid gap-2">
      <button type="button" className={`gbtn gbtn-big gbtn-auto ${busy ? 'pulse' : ''}`} onClick={run} disabled={busy}>
        ⚡ {busy ? t('auto.busy') : t('auto.button')}
      </button>
      {!current && !noteVisible && <p className="m-0 text-center text-sm text-soft italic">{t('auto.hint', { mode: t(`mode.${config.mode}`) })}</p>}
      {noteVisible && (
        <div className="sheet grid justify-items-center gap-2 text-center" role="status">
          <span className="text-amber italic">
            {noteVisible.type === 'error' ? t('auto.error', { msg: noteVisible.detail }) : t(`auto.${noteVisible.type}`)}
          </span>
          {noteVisible.type === 'needParts' && <button type="button" className="gbtn" onClick={() => { setNote(null); onAddParts(); }}>{t('auto.addParts')}</button>}
        </div>
      )}
      {current && (
        <div className="sheet grid justify-items-center gap-2 text-center">
          <p className="m-0 text-lg font-semibold text-lime italic" role="status">{message()}</p>
          <button type="button" className="gbtn" onClick={() => { onUndo(current.before); onResult(null); }}>↺ {t('auto.undo')}</button>
        </div>
      )}
      {current && expert && <Compare game={game} result={current} />}
    </div>
  );
}
