import { useRef } from 'react';
import { useI18n } from '../../i18n/react.js';
import Glyph from '../Glyph.jsx';
import Modal, { autofocus } from '../Modal.jsx';
import { pickSave } from '../pickSave.js';

/** Asked once the game folder is chosen and no savegame is open yet. */
export default function SaveOffer({ garage, onEnd }) {
  const { t } = useI18n();
  const input = useRef(null);
  // A closed file dialog leaves the question open; anything else answers it.
  const choose = async () => {
    const opened = await pickSave(garage, input.current);
    if (opened !== null) onEnd(opened);
  };
  const take = async (event) => {
    const [blob] = event.target.files;
    event.target.value = '';
    if (blob) onEnd(await garage.open(blob));
  };

  return (
    <Modal title={t('planner.askSave')} onClose={() => onEnd(false)}>
      <p className="mt-0 text-sm italic">{t('planner.askSaveText')}</p>
      <p className="text-xs text-soft italic">{t('garage.where')}</p>
      {/* Inside the dialog: what is outside cannot be clicked while it is open. */}
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={t('garage.open')} onChange={take} />
      <form method="dialog" className="flex flex-wrap justify-end gap-2">
        <button className="gbtn">{t('planner.askLater')}</button>
        <button type="button" className="gbtn gbtn-run" ref={autofocus} onClick={choose}><Glyph name="folder" /> {t('garage.open')}</button>
      </form>
    </Modal>
  );
}
