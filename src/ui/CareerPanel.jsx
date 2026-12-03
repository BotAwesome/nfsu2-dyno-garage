// Money, unlocking and career progress of the opened profile.
import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '../i18n/react.js';
import { careerState, LAST_STAGE } from '../save/career.js';
import { MAX_MONEY } from '../save/profile.js';
import Modal, { autofocus } from './Modal.jsx';
import Glyph from './Glyph.jsx';

function Money({ garage }) {
  const { t, num } = useI18n();
  const id = useId();
  const { money } = garage.profile;
  const [invalidAt, setInvalidAt] = useState(null); // the saved amount while the field was found invalid
  const [spoken, setSpoken] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const invalid = invalidAt === money;
  const error = t('garage.moneyError', { max: num(MAX_MONEY, 0) });

  const check = (input, announce) => {
    const bad = input.matches(':user-invalid');
    setInvalidAt(bad ? money : null);
    if (!bad) {
      clearTimeout(timer.current);
      setSpoken('');
    } else if (announce && !invalid) {
      // A moment later, so it does not talk over whatever receives focus next.
      timer.current = setTimeout(() => setSpoken(`${t('garage.money')}: ${t('garage.error')}: ${error}`), 500);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('money');
    garage.setMoney(Number(value), ['garage.done.money', { money: num(Number(value), 0) }]);
  };

  return (
    <form className="grid gap-1" onSubmit={submit}>
      <label htmlFor={id} className="font-semibold italic">{t('garage.money')}: <span className="text-lime">{num(money, 0)} $</span></label>
      <div className="flex flex-wrap gap-2">
        <div className="grid min-w-40 flex-1">
          <input
            key={money}
            id={id}
            name="money"
            type="number"
            inputMode="numeric"
            min="0"
            max={MAX_MONEY}
            step="1"
            required
            defaultValue={money}
            aria-invalid={invalid}
            aria-describedby={invalid ? `${id}-error` : undefined}
            onBlur={(e) => check(e.target, true)}
            onInput={(e) => invalid && check(e.target)}
            onInvalid={(e) => check(e.target)}
          />
          <span id={`${id}-error`} className="error-msg"><span role="img" aria-label={t('garage.error')}><Glyph name="error" /></span> {error}</span>
          <span className="sr-only" aria-live="polite">{invalid ? spoken : ''}</span>
        </div>
        <button className="gbtn self-start"><Glyph name="money" /> {t('garage.moneySet')}</button>
      </div>
    </form>
  );
}

export default function CareerPanel({ garage }) {
  const { t } = useI18n();
  const [finishing, setFinishing] = useState(false);
  const { profile, career } = garage;
  const state = careerState(profile.bytes, career);
  const owners = profile.slots.filter((s) => s.group !== 'myCars' && s.car && !s.unlocked);
  const complete = state.stage === LAST_STAGE && state.won === state.races;

  return (
    <section className="cell grid gap-3 p-3" aria-labelledby="garage-progress">
      <h3 id="garage-progress" className="subtitle m-0">{t('garage.progress')}</h3>
      <Money garage={garage} />
      <p className="m-0 text-sm italic">{t(state.stage === LAST_STAGE ? 'garage.stateDone' : 'garage.state', { stage: state.stage, won: state.won, races: state.races })}</p>
      <div className="grid gap-2 @2xl:grid-cols-3">
        <div className="grid content-start gap-1">
          <button type="button" className="gbtn" disabled={!owners.length} onClick={() => garage.unlock(owners, ['garage.done.unlockedAll'])}><Glyph name="unlock" /> {t('garage.unlockAll')}</button>
          <p className="m-0 text-xs text-soft italic">{t('garage.unlockAllHint')}</p>
        </div>
        <div className="grid content-start gap-1">
          <button type="button" className="gbtn" onClick={() => garage.showShops(['garage.done.shops'])}><Glyph name="pin" /> {t('garage.shops')}</button>
          <p className="m-0 text-xs text-soft italic">{t('garage.shopsHint')}</p>
        </div>
        <div className="grid content-start gap-1">
          <button type="button" className="gbtn" disabled={complete} onClick={() => setFinishing(true)}><Glyph name="trophy" /> {t('garage.finish')}</button>
          <p className="m-0 text-xs text-soft italic">{t('garage.finishHint')}</p>
        </div>
      </div>

      {finishing && (
        <Modal title={t('garage.finishTitle')} onClose={() => setFinishing(false)}>
          <p className="text-sm italic">{t('garage.finishText')}</p>
          <form method="dialog" className="flex flex-wrap justify-end gap-2">
            <button className="gbtn" onClick={() => garage.finishCareer(['garage.done.finished'])}><Glyph name="trophy" /> {t('garage.finish')}</button>
            <button className="gbtn gbtn-run" ref={autofocus}>{t('garage.cancel')}</button>
          </form>
        </Modal>
      )}
    </section>
  );
}
