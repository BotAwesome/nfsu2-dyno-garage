import { useI18n } from '../i18n/react.js';
import Glyph from './Glyph.jsx';
import Modal, { autofocus } from './Modal.jsx';
import { slotName } from './slotName.js';

/**
 * A dialog that asks for one slot of the garage. `slots` are the slots to show, `label(slot)` the name of its car,
 * `note(slot)` a short remark, `disabled(slot)` whether it cannot be chosen.
 */
export default function SlotPicker({ title, hint, slots, label, note, disabled, onPick, onClose }) {
  const { t } = useI18n();
  const section = (heading, list) => list.length > 0 && (
    <section className="grid gap-2">
      <h4 className="subtitle m-0">{t(heading)}</h4>
      <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 @3xl:grid-cols-4">
        {list.map((slot) => (
          <li key={slot.key} className="grid">
            <button type="button" className={`gbtn grid content-start justify-items-start gap-0.5 px-3 py-2 text-left ${slot.car ? '' : 'border-dashed'}`} disabled={disabled(slot)} onClick={() => onPick(slot)}>
              <span className="text-xs text-soft">{slotName(t, slot)}</span>
              <span className="max-w-full truncate max-md:whitespace-normal">{slot.car ? label(slot) : t('garage.slotFree')}</span>
              {note(slot) && <span className="text-xs text-amber">{note(slot)}</span>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <Modal title={title} onClose={onClose} dismissable wide>
      <p className="mt-0 text-sm italic">{hint}</p>
      <form method="dialog" className="grid gap-3">
        <div className="flex justify-end">
          <button className="gbtn" ref={autofocus}><Glyph name="left" /> {t('garage.cancel')}</button>
        </div>
        <div className="@container grid gap-3">
          {section('garage.careerCars', slots.filter((s) => s.group !== 'myCars'))}
          {section('garage.myCarsShort', slots.filter((s) => s.group === 'myCars'))}
        </div>
      </form>
    </Modal>
  );
}
