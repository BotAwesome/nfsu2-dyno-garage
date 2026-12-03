import { useRef, useState } from 'react';
import { useI18n } from '../i18n/react.js';
import { Window } from './kit.jsx';
import { carName } from './names.js';

const canPick = () => typeof window.showOpenFilePicker === 'function';

/** The savegame screen: open a file, pick one of your cars, save it back. */
export default function MyGarage({ game, garage }) {
  const { t, num } = useI18n();
  const input = useRef(null);
  const dialog = useRef(null);
  const [over, setOver] = useState(false);
  const { file, profile, edit, datasetName, message, drafts } = garage;
  const changed = Object.keys(drafts).length;
  const nameOf = (carId) => carName(game[datasetName].cars.find((c) => c.id === carId));

  const choose = async () => {
    if (!canPick()) return input.current.click();
    try {
      const [handle] = await window.showOpenFilePicker();
      await garage.open(await handle.getFile(), handle);
    } catch (error) {
      if (error.name !== 'AbortError') garage.fail(error);
    }
  };

  const drop = async (event) => {
    event.preventDefault();
    setOver(false);
    const item = event.dataTransfer.items[0];
    if (item?.kind !== 'file') return;
    // Both have to be requested before the first await, or the browser drops the data.
    const blob = item.getAsFile();
    const handle = item.getAsFileSystemHandle?.();
    await garage.open(blob, await handle?.catch(() => null));
  };

  const save = () => (file.handle ? dialog.current.showModal() : garage.store('download'));

  return (
    <Window title={t('garage.title')}>
      <div
        className={`sheet grid gap-3 ${over ? 'outline-2 outline-lime outline-dashed' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
        onDrop={drop}
      >
        <input
          ref={input}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label={t('garage.open')}
          onChange={(e) => { const [blob] = e.target.files; if (blob) garage.open(blob); e.target.value = ''; }}
        />
        {!file ? (
          <>
            <button type="button" className="gbtn gbtn-big" onClick={choose}>📂 {t('garage.open')}</button>
            <p className="m-0 text-center text-sm text-soft italic">{t('garage.hint')}</p>
            <p className="m-0 text-center text-xs text-soft italic">{t('garage.where')}</p>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="m-0 text-sm text-soft italic">{t('garage.loaded', { file: file.save.fileName, n: profile.cars.length })}</p>
              <div className="flex flex-wrap items-center gap-2">
                {file.save.profiles.length > 1 && (
                  <select aria-label={t('garage.profile')} value={file.profile} onChange={(e) => garage.selectProfile(Number(e.target.value))}>
                    {file.save.profiles.map((p, i) => <option key={p.path} value={i}>{p.name}</option>)}
                  </select>
                )}
                <button type="button" className="gbtn text-sm" onClick={garage.close}>{t('garage.close')}</button>
              </div>
            </div>
            <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 @md:grid-cols-2 @3xl:grid-cols-4">
              {profile.cars.map((car) => {
                const known = game[datasetName].cars.some((c) => c.id === car.carId);
                const mine = edit?.path === profile.path && edit.car.key === car.key;
                return (
                  <li key={car.key} className="grid">
                    <button type="button" className="gbtn grid justify-items-start gap-0.5 px-3 py-2 text-left" aria-pressed={mine} disabled={!known} onClick={() => garage.pick(car)}>
                      <span className="max-w-full truncate">{known ? nameOf(car.carId) : t('garage.unknown')}</span>
                      <span className="text-xs text-soft">{t(`garage.group.${car.group}`)} · {t('garage.parts', { n: num(car.parts.length, 0) })}</span>
                      {drafts[garage.draftKey(car)] && <span className="text-xs text-amber">● {t('garage.changed')}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {!profile.cars.length && <p className="m-0 text-center text-sm text-soft italic">{t('garage.empty')}</p>}
            {edit ? (
              <div className="cell grid gap-2 p-3">
                <p className="m-0 text-lime italic">{t('garage.editing', { car: nameOf(edit.car.carId) })}</p>
                <p className="m-0 text-xs text-soft italic">{t('garage.editingHint')}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="gbtn gbtn-run basis-full" disabled={!changed} onClick={save}>💾 {t('garage.save')}</button>
                  <button type="button" className="gbtn" disabled={!drafts[garage.draftKey(edit.car)]} onClick={garage.revert}>{t('garage.revert')}</button>
                  <button type="button" className="gbtn" onClick={garage.leave}>{t('garage.done')}</button>
                </div>
              </div>
            ) : (
              <>
                <p className="m-0 text-center text-sm text-soft italic">{t('garage.pick')}</p>
                {changed > 0 && <button type="button" className="gbtn gbtn-run" onClick={save}>💾 {t('garage.save')}</button>}
              </>
            )}
          </>
        )}
        <p className="m-0 text-center text-sm text-lime italic empty:hidden" role="status">{message && t(...message)}</p>
      </div>

      <dialog ref={dialog} aria-labelledby="garage-confirm" className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl border-2 border-soft bg-ink p-4 text-white">
        <h1 id="garage-confirm" className="subtitle">{t('garage.confirmTitle', { file: file?.save.fileName ?? '' })}</h1>
        <p className="text-sm italic">{t('garage.confirmText')}</p>
        <form method="dialog" className="flex flex-wrap justify-end gap-2">
          <button className="gbtn" autoFocus>{t('garage.cancel')}</button>
          <button className="gbtn" onClick={() => garage.store('download')}>{t('garage.confirmDownload')}</button>
          <button className="gbtn gbtn-run" onClick={() => garage.store('write')}>{t('garage.confirmWrite')}</button>
        </form>
      </dialog>
    </Window>
  );
}
