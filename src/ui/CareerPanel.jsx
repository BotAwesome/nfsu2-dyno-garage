// Money, unlocking and career progress of the opened profile.
import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '../i18n/react.js';
import { careerRaces, careerState, LAST_STAGE } from '../save/career.js';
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

/** The story stage and the races of each stage, one by one. */
function Story({ garage }) {
  const { t } = useI18n();
  const id = useId();
  const { profile, career } = garage;
  const { stage, stages, photos } = careerRaces(profile.bytes, career);
  const stageName = (n) => t(n === 0 ? 'garage.stageStart' : n === LAST_STAGE ? 'garage.stageEnd' : 'garage.stageOption', { n });
  const kinds = { 1: 'garage.raceUrl', 2: 'garage.raceSponsor', 3: 'garage.race' };

  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <label htmlFor={id} className="font-semibold italic">{t('garage.stage')}</label>
        <select id={id} className="justify-self-start" value={stage} onChange={(e) => garage.setStage(Number(e.target.value), ['garage.done.stage', { stage: stageName(Number(e.target.value)) }])}>
          {Array.from({ length: LAST_STAGE + 1 }, (_, n) => <option key={n} value={n}>{stageName(n)}</option>)}
        </select>
        <p className="m-0 text-xs text-soft italic">{t('garage.stageHint')}</p>
      </div>
      <details className="grid gap-2">
        <summary className="cursor-pointer font-semibold italic">{t('garage.races')}</summary>
        <p className="m-0 mt-2 text-xs text-soft italic">{t('garage.racesHint')}</p>
        {stages.map(({ stage: n, races }) => {
          const won = races.filter((r) => r.won).length;
          const count = {};
          return (
            <section key={n} className="grid gap-1" aria-label={stageName(n)}>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="subtitle m-0 mr-auto">{stageName(n)} · {t('garage.racesCount', { won, total: races.length })}</h4>
                <button type="button" className="gbtn text-sm" disabled={won === races.length} onClick={() => garage.setRaces(n, true, ['garage.done.races'])}>{t('garage.winAll')}</button>
                <button type="button" className="gbtn text-sm" disabled={won === 0} onClick={() => garage.setRaces(n, false, ['garage.done.races'])}>{t('garage.openAll')}</button>
              </div>
              <ul className="m-0 grid list-none grid-cols-3 gap-1 p-0 @2xl:grid-cols-6">
                {races.map((race) => {
                  count[race.kind] = (count[race.kind] ?? 0) + 1;
                  return (
                    <li key={race.hash} className="grid">
                      <button type="button" className="gbtn px-2 py-1 text-sm" aria-pressed={race.won} onClick={() => garage.setRaces([race.hash], !race.won, null)}>
                        {race.won && <Glyph name="trophy" />} {t(kinds[race.kind])} {count[race.kind]}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="subtitle m-0 mr-auto">{t('garage.photos', { won: photos.won, total: photos.total })}</h4>
          <button type="button" className="gbtn text-sm" disabled={photos.won === photos.total} onClick={() => garage.setRaces('photos', true, ['garage.done.races'])}>{t('garage.winAll')}</button>
          <button type="button" className="gbtn text-sm" disabled={photos.won === 0} onClick={() => garage.setRaces('photos', false, ['garage.done.races'])}>{t('garage.openAll')}</button>
        </div>
      </details>
    </div>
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

      <Story garage={garage} />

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
