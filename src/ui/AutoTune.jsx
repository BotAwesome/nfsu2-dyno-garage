import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { signature } from '../analyze.js';
import { MODES } from '../physics/model.js';
import { useI18n } from '../i18n/react.js';
import { setupKey } from '../state.js';
import { onScreen, tuneOne } from '../sweep.js';
import { reveal } from './useMedia.js';
import Glyph from './Glyph.jsx';

/** A short pause lets the browser draw the busy state. */
const pause = () => new Promise((resolve) => setTimeout(resolve, 30));

/**
 * The buttons under the graph: `lead` (the test run), auto tune and all race types, with their
 * results. With a `dock` the first two are put there instead, where a phone keeps them in reach.
 */
export default function AutoTune({ game, config, owner, lead, result, onResult, onTuned, onUndo, onAddParts, startTunes, sweep, onSweep, onUndoSweep, dock }) {
  const panel = useRef(null);
  const { t, num } = useI18n();
  const [busy, setBusy] = useState(null); // null, 'one' or the number of the race type being tuned
  const [note, setNote] = useState(null);
  const { single: current, swept } = onScreen(result, sweep, owner, config);
  const noteVisible = note && note.key === setupKey(config) ? note : null;

  // What is on screen now, so a long run notices that the player moved on.
  const screen = `${owner}${signature(config)}`;
  const live = useRef(screen);
  useEffect(() => {
    live.current = screen;
    return () => { live.current = null; };
  }, [screen]);

  const say = (type, detail) => setNote({ key: setupKey(config), type, detail });

  const run = async () => {
    setBusy('one');
    setNote(null);
    await pause();
    try {
      const found = tuneOne(game, config);
      if (!found.variables) say('needParts');
      else if (!found.message) say('none');
      else {
        onResult(found);
        onTuned(found.before, found.after);
      }
    } catch (error) {
      say('error', error.message);
    } finally {
      setBusy(null);
    }
  };

  const runAll = async () => {
    const started = screen;
    const tunes = startTunes();
    const runs = {};
    setNote(null);
    try {
      for (const [i, mode] of MODES.entries()) {
        setBusy(i + 1);
        await pause();
        // The player changed something in the meantime: their setup wins.
        if (live.current !== started) return;
        runs[mode] = tuneOne(game, { ...config, mode, tune: tunes[mode] });
      }
      const all = Object.values(runs);
      if (all.every((r) => !r.variables)) say('needParts');
      else if (all.every((r) => !r.message)) say('all.none');
      else onSweep(config, runs);
    } catch (error) {
      say('error', error.message);
    } finally {
      setBusy(null);
    }
  };

  const message = (form, [kind, vars]) => t(`auto.${form}.${kind}`, vars && { ...vars, v: vars.v === undefined ? undefined : num(vars.v, 2) });
  const all = typeof busy === 'number';

  const pair = (
    <div className={dock ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 gap-2 @xs:grid-cols-2'}>
      {lead}
      <button type="button" className={`gbtn gbtn-big gbtn-auto px-2 text-base @md:text-lg ${busy === 'one' ? 'pulse' : ''}`} onClick={run} disabled={!!busy}>
        <Glyph name="bolt" /> {busy === 'one' ? t('auto.busy') : t('auto.button')}
      </button>
    </div>
  );
  // Pressed at the bottom of a phone, the dyno that answers comes into view.
  const showDyno = () => reveal(panel.current.closest('section'), 'start');

  return (
    <div ref={panel} className="grid gap-2">
      {dock ? createPortal(<div onClick={showDyno}>{pair}</div>, dock) : pair}
      <button type="button" className={`gbtn ${all ? 'pulse' : ''}`} onClick={runAll} disabled={!!busy}>
        <Glyph name="bolt" /> {all ? t('auto.all.busy', { n: busy, total: MODES.length }) : t('auto.all.button', { total: MODES.length })}
      </button>
      {!current && !swept && !noteVisible && <p className="m-0 text-center text-sm text-soft italic">{t('auto.hint', { mode: t(`mode.${config.mode}`) })}</p>}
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
          <p className="m-0 text-lg font-semibold text-lime italic" role="status">{message('done', current.message)}</p>
          <button type="button" className="gbtn" onClick={() => { onUndo(current.before); onResult(null); }}><Glyph name="undo" /> {t('auto.undo')}</button>
        </div>
      )}
      {swept && (
        <div className="sheet grid justify-items-center gap-1.5 text-center">
          <p className="m-0 font-semibold text-lime italic" role="status">{t('auto.all.done')}</p>
          <ul className="m-0 grid w-full list-none gap-0.5 p-0 text-left text-xs">
            {MODES.map((mode) => (
              <li key={mode} className={`cell flex flex-wrap justify-between gap-x-2 px-2 py-0.5 ${mode === config.mode ? 'text-lime' : ''}`} aria-current={mode === config.mode || undefined}>
                <span className="font-semibold">{t(`mode.${mode}`)}</span>
                <span className="italic">{swept.runs[mode].message ? message('short', swept.runs[mode].message) : t('auto.short.none')}</span>
              </li>
            ))}
          </ul>
          <p className="m-0 text-xs text-soft italic">{t('auto.all.hint')}</p>
          <button type="button" className="gbtn" onClick={onUndoSweep}><Glyph name="undo" /> {t('auto.all.undo')}</button>
        </div>
      )}
    </div>
  );
}
