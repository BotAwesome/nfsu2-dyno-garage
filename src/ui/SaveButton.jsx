import { useRef } from 'react';
import { useI18n } from '../i18n/react.js';
import { autofocus } from './Modal.jsx';
import Glyph from './Glyph.jsx';

/** Writes the opened savegame. It sits in the top bar, so it is in reach from every page. */
export default function SaveButton({ garage }) {
  const { t } = useI18n();
  const dialog = useRef(null);
  const { file } = garage;
  if (!file) return null;
  const save = () => (file.handle ? dialog.current.showModal() : garage.store('download'));

  return (
    <>
      <button type="button" className="gbtn gbtn-run max-md:px-3" disabled={!garage.unsaved} title={t('garage.save')} onClick={save}><Glyph name="save" /> {t('garage.saveShort')}</button>
      <dialog ref={dialog} aria-labelledby="garage-confirm" className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl border-2 border-soft bg-ink p-4 text-white">
        <h1 id="garage-confirm" className="subtitle">{t('garage.confirmTitle', { file: file.save.fileName })}</h1>
        <p className="text-sm italic">{t('garage.confirmText')}</p>
        <form method="dialog" className="flex flex-wrap justify-end gap-2">
          <button className="gbtn" ref={autofocus}>{t('garage.cancel')}</button>
          <button className="gbtn" onClick={() => garage.store('download')}>{t('garage.confirmDownload')}</button>
          <button className="gbtn gbtn-run" onClick={() => garage.store('write')}>{t('garage.confirmWrite')}</button>
        </form>
      </dialog>
    </>
  );
}
