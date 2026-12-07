import { useRef } from 'react';
import { useI18n } from '../i18n/react.js';
import Modal, { autofocus } from './Modal.jsx';

/** Asked once at the first visit: the PC game or Underground 2 Revived. Escape takes Revived, where most players are. */
export default function VersionAsk({ onPick }) {
  const { t } = useI18n();
  const done = useRef(false);
  const pick = (version) => {
    done.current = true;
    onPick(version);
  };
  return (
    <Modal title={t('version.title')} onClose={() => !done.current && pick('revived')}>
      <p className="mt-0 mb-4 text-soft italic">{t('version.text')}</p>
      <form method="dialog" className="grid gap-3">
        {['revived', 'original'].map((v) => (
          <button key={v} className="gbtn grid justify-items-start gap-1 px-4 py-3 text-left" ref={v === 'revived' ? autofocus : undefined} onClick={() => pick(v)}>
            <strong className="text-lg">{t(`version.${v}`)}</strong>
            <span className="text-sm font-normal text-balance text-soft">{t(`version.${v}Hint`)}</span>
          </button>
        ))}
      </form>
    </Modal>
  );
}
