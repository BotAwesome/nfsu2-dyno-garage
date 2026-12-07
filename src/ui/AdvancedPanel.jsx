// The profiles of a backup and the advanced view of the opened savegame, at the bottom of the editor.
import { useId, useState } from 'react';
import { useI18n } from '../i18n/react.js';
import { careerState } from '../save/career.js';
import Glyph from './Glyph.jsx';
import Modal, { autofocus } from './Modal.jsx';

function Profiles({ garage }) {
  const { t, num } = useI18n();
  const id = useId();
  const [naming, setNaming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState(null);
  const { file, profile } = garage;

  const submit = (event) => {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get('name').trim();
    const failed = garage.duplicateProfile(name, ['garage.done.duplicated', { name }]);
    if (failed) setProblem(failed);
    else setNaming(false);
  };

  return (
    <section className="grid gap-2" aria-labelledby={`${id}-profiles`}>
      <h4 id={`${id}-profiles`} className="subtitle m-0">{t('garage.profiles')}</h4>
      <ul className="m-0 grid list-none gap-1 p-0">
        {file.save.profiles.map((p, i) => (
          <li key={p.path}>
            <button type="button" className="gbtn px-3 py-1 text-sm" aria-pressed={i === file.profile} onClick={() => garage.selectProfile(i)}>{t('garage.profileLine', { name: p.name, n: num(p.cars.length, 0) })}</button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="gbtn" onClick={() => { setProblem(null); setNaming(true); }}><Glyph name="copy" /> {t('garage.duplicate')}</button>
        <button type="button" className="gbtn" disabled={file.save.profiles.length < 2} onClick={() => setRemoving(true)}><Glyph name="trash" /> {t('garage.deleteProfile')}</button>
      </div>
      <p className="m-0 text-xs text-soft italic">{t('garage.profileHint')}</p>

      {naming && (
        <Modal title={t('garage.duplicateTitle', { name: profile.name })} onClose={() => setNaming(false)}>
          <form onSubmit={submit} className="grid gap-3">
            <p className="m-0 text-sm italic">{t('garage.duplicateText')}</p>
            <label className="grid gap-1 text-sm italic">{t('garage.profileName')}
              <input name="name" required maxLength={7} pattern="[A-Za-z0-9_\-]([A-Za-z0-9 _\-]{0,5}[A-Za-z0-9_\-])?" autoComplete="off" ref={autofocus} />
            </label>
            {problem && <p className="m-0 text-amber" role="alert">{t(problem[0], problem[1])}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="gbtn" onClick={() => setNaming(false)}>{t('garage.cancel')}</button>
              <button className="gbtn gbtn-run"><Glyph name="copy" /> {t('garage.duplicate')}</button>
            </div>
          </form>
        </Modal>
      )}

      {removing && (
        <Modal title={t('garage.deleteProfileTitle', { name: profile.name })} onClose={() => setRemoving(false)}>
          <p className="text-sm italic">{t('garage.deleteProfileText')}</p>
          <form method="dialog" className="flex flex-wrap justify-end gap-2">
            <button className="gbtn" onClick={() => garage.deleteProfile(['garage.done.deleted', { name: profile.name }])}><Glyph name="trash" /> {t('garage.deleteProfile')}</button>
            <button className="gbtn gbtn-run" ref={autofocus}>{t('garage.keep')}</button>
          </form>
        </Modal>
      )}
    </section>
  );
}

/** What the savegame holds, file by file, and what saving will write. */
function Files({ garage }) {
  const { t, num } = useI18n();
  const { file, profile, career } = garage;
  const { stage, won, races } = careerState(profile.bytes, career);
  const state = (f, extra) => (!f ? t('garage.adv.missing') : f.linked === false ? t('garage.adv.notLinked') : extra ?? t('garage.adv.linked'));
  const entries = (f) => (f ? t('garage.adv.entries', { n: num((f.bytes.length - 16) / 32, 0) }) : t('garage.adv.missing'));
  const written = [
    profile.changed && profile.path.split('/').pop(), profile.garageChanged && 'GARAGE.DAT', profile.garage2Changed && 'GARAGE2.DAT',
    profile.modpartsChanged && 'MODPARTS.DAT', profile.modparts2Changed && 'MODPARTS2.DAT',
  ].filter(Boolean);
  const rows = [
    [t('garage.adv.profileFile'), `${profile.path} · ${num(profile.bytes.length, 0)} B`],
    ['GARAGE.DAT', state(profile.garage)],
    ['GARAGE2.DAT', state(profile.garage2)],
    ['MODPARTS.DAT', entries(profile.modparts)],
    ['MODPARTS2.DAT', entries(profile.modparts2)],
    [t('garage.money'), `${num(profile.money, 0)} $`],
    [t('garage.stage'), `${stage} · ${t('garage.racesCount', { won, total: races })}`],
    [t('garage.adv.changes'), written.length ? written.join(', ') : t('garage.adv.none')],
  ];
  return (
    <section className="grid gap-2" aria-label={t('garage.adv.files')}>
      <h4 className="subtitle m-0">{t('garage.adv.files')}</h4>
      <dl className="m-0 grid grid-cols-1 gap-y-1 text-sm md:grid-cols-[auto_1fr] md:gap-x-4">
        {rows.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-soft italic">{name}</dt>
            <dd className="m-0 break-all">{value}</dd>
          </div>
        ))}
      </dl>
      {file.save.web && <p className="m-0 text-xs text-soft italic">{t('garage.adv.webHint')}</p>}
    </section>
  );
}

export default function AdvancedPanel({ garage }) {
  const { t } = useI18n();
  return (
    <details className="cell grid gap-3 p-3">
      <summary className="cursor-pointer font-semibold italic">{t('garage.advanced')}</summary>
      <div className="mt-3 grid gap-4">
        <p className="m-0 text-xs text-soft italic">{t('garage.adv.hint')}</p>
        {garage.file.save.type === 'zip' && <Profiles garage={garage} />}
        <Files garage={garage} />
      </div>
    </details>
  );
}
