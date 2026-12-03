import { useState } from 'react';
import { tunedModes } from '../copytune.js';
import { MODES } from '../physics/model.js';
import { useI18n } from '../i18n/react.js';
import Glyph from './Glyph.jsx';
import Modal, { autofocus } from './Modal.jsx';
import { carName } from './names.js';
import { carPicture } from './pictures.js';
import { slotName } from './slotName.js';

/**
 * Takes over the tuning of another car: `sources` are the cars that have one, `copied` tells what
 * was just taken over and can be undone.
 */
export default function CopyTune({ game, config, sources, copied, onCopy, onUndo }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const cars = game[config.dataset].cars;
  const nameOf = (carId) => carName(cars.find((c) => c.id === carId));
  const modes = all ? MODES : [config.mode];

  const offered = open ? sources().filter((s) => cars.some((c) => c.id === s.carId) && tunedModes(s.tunes).some((mode) => modes.includes(mode))) : [];

  return (
    <>
      <button type="button" className="gbtn text-sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Glyph name="swap" /> {t('copy.button')}
      </button>
      {copied && (
        <div className="sheet flex w-full flex-wrap items-center justify-center gap-2 text-center">
          <p className="m-0 text-sm text-lime italic" role="status">{t(copied.skipped ? 'copy.doneSkipped' : 'copy.done', { car: nameOf(copied.carId), n: copied.skipped })}</p>
          <button type="button" className="gbtn text-sm" onClick={onUndo}><Glyph name="undo" /> {t('auto.undo')}</button>
        </div>
      )}
      {open && (
        <Modal title={t('copy.title', { car: nameOf(config.carId) })} onClose={() => setOpen(false)} dismissable>
          <div className="grid gap-3">
            <p className="m-0 text-sm text-soft italic">{t('copy.hint')}</p>
            <div role="group" aria-label={t('copy.scope')} className="grid grid-cols-2 gap-1">
              <button type="button" className="gbtn px-2! text-sm" aria-pressed={!all} onClick={() => setAll(false)}>{t(`mode.${config.mode}`)}</button>
              <button type="button" className="gbtn px-2! text-sm" aria-pressed={all} onClick={() => setAll(true)}>{t('copy.allModes', { total: MODES.length })}</button>
            </div>
            <form method="dialog" className="grid gap-2">
              <ul className="m-0 grid list-none gap-2 p-0">
                {offered.map((source) => (
                  <li key={source.key} className="grid">
                    <button className="gbtn flex items-center gap-3 px-3 text-left" onClick={() => onCopy(source, modes)}>
                      <img src={carPicture(source.carId)} alt="" width="400" height="225" className="h-auto w-24 flex-none" />
                      <span className="min-w-0">
                        <span className="block">{nameOf(source.carId)}</span>
                        <span className="block text-xs text-soft">
                          {source.slot ? slotName(t, source.slot) : t('copy.free')} · {tunedModes(source.tunes).map((mode) => t(`mode.${mode}`)).join(', ')}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {!offered.length && <p className="m-0 text-sm text-amber italic">{t('copy.none')}</p>}
              <div className="flex justify-end">
                <button className="gbtn" ref={autofocus}>{t('garage.cancel')}</button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </>
  );
}
