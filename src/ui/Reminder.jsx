import { useRef } from 'react';
import { useI18n } from '../i18n/react.js';
import Glyph from './Glyph.jsx';
import { pickSave } from './pickSave.js';

/** Says that last time's savegame is open again: the game may have saved a newer one since. */
export default function Reminder({ garage }) {
  const { t } = useI18n();
  const input = useRef(null);
  const { fileName, fileTime } = garage.reminder;
  const date = fileTime ? new Date(fileTime).toLocaleString(document.documentElement.lang || undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null;

  return (
    <div className="reminder cell flex w-full flex-wrap items-center justify-center gap-x-4 gap-y-2 px-3 py-2 text-sm italic" role="status">
      <p className="m-0 text-center">
        <span className="text-lime">{t('garage.restored', { file: fileName })}</span>{date && <> {t('garage.restoredFrom', { date })}</>}
        <span className="block text-amber">{t('garage.newer')}{garage.unsaved && <> {t('garage.losesChanges')}</>}</span>
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="gbtn gbtn-run text-sm" onClick={() => pickSave(garage, input.current)}><Glyph name="folder" /> {t('garage.loadNewer')}</button>
        <button type="button" className="gbtn text-sm" onClick={garage.dismissReminder}>{t('garage.keepThis')}</button>
      </div>
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={t('garage.loadNewer')} onChange={(e) => { const [blob] = e.target.files; if (blob) garage.open(blob); e.target.value = ''; }} />
    </div>
  );
}
