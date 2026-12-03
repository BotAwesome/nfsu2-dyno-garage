import { useState } from 'react';
import { useI18n } from '../i18n/react.js';
import Glyph from './Glyph.jsx';
import Modal, { autofocus } from './Modal.jsx';

const SEEN = 'nfsu2-dyno-welcome';

/** Without storage (some browsers on a file from disk) the note shows on every visit. */
function wasSeen() {
  try {
    return localStorage.getItem(SEEN) !== null;
  } catch {
    return false;
  }
}

/** What the tool can do, in a few lines, on the first visit. */
export default function Welcome() {
  const { t } = useI18n();
  const [open, setOpen] = useState(() => !wasSeen());
  if (!open) return null;

  const close = () => {
    try {
      localStorage.setItem(SEEN, '1');
    } catch {
      // Nothing to remember it with.
    }
    setOpen(false);
  };
  const points = [['editor', t('welcome.save')], ['bolt', t('welcome.tune')], ['telemetry', t('welcome.dyno')], ['swap', t('welcome.copy')]];

  return (
    <Modal title={t('welcome.title')} onClose={close} dismissable>
      <ul className="m-0 grid list-none gap-3 p-0">
        {points.map(([glyph, text]) => (
          <li key={glyph} className="flex items-center gap-3">
            <Glyph name={glyph} className="text-2xl text-lime" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <form method="dialog" className="mt-4 flex flex-wrap justify-end gap-2">
        <button className="gbtn" onClick={() => { location.hash = 'garage'; }}><Glyph name="folder" /> {t('welcome.open')}</button>
        <button className="gbtn gbtn-run" ref={autofocus}>{t('welcome.start')}</button>
      </form>
    </Modal>
  );
}
