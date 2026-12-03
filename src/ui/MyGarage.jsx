import { useRef, useState } from 'react';
import { useI18n } from '../i18n/react.js';
import CareerPanel from './CareerPanel.jsx';
import GarageSlots from './GarageSlots.jsx';
import { Window } from './kit.jsx';
import Glyph from './Glyph.jsx';

const canPick = () => typeof window.showOpenFilePicker === 'function';

/** The savegame screen: open a file, pick one of your cars, save it back. */
export default function MyGarage({ game, garage }) {
  const { t, num } = useI18n();
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const { file, profile } = garage;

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
            <button type="button" className="gbtn gbtn-big" onClick={choose}><Glyph name="folder" /> {t('garage.open')}</button>
            <p className="m-0 text-center text-sm text-soft italic">{t('garage.hint')}</p>
            <p className="m-0 text-center text-xs text-soft italic">{t('garage.where')}</p>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="m-0 text-sm text-soft italic">
                {t('garage.loaded', { file: file.save.fileName, n: num(profile.cars.length, 0) })}
                {garage.unsaved && <span className="block text-amber">{t('garage.unsaved')}</span>}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {file.save.profiles.length > 1 && (
                  <select aria-label={t('garage.profile')} value={file.profile} onChange={(e) => garage.selectProfile(Number(e.target.value))}>
                    {file.save.profiles.map((p, i) => <option key={p.path} value={i}>{p.name}</option>)}
                  </select>
                )}
                <button type="button" className="gbtn text-sm" disabled={!garage.unsaved} onClick={garage.discard}><Glyph name="undo" /> {t('garage.discard')}</button>
                <button type="button" className="gbtn text-sm" onClick={garage.close}>{t('garage.close')}</button>
              </div>
            </div>
            {profile.garage && !profile.garage.linked && (
              <div className="cell grid gap-2 p-3">
                <p className="m-0 font-semibold text-amber italic">{t('garage.staleTitle')}</p>
                <p className="m-0 text-sm italic">{t('garage.staleText')}</p>
                <button type="button" className="gbtn justify-self-start" onClick={() => garage.relink(['garage.done.relinked'])}><Glyph name="link" /> {t('garage.relink')}</button>
              </div>
            )}
            <div className="grid grid-cols-1 items-start gap-3 @7xl:grid-cols-[minmax(0,1fr)_26rem] @7xl:grid-rows-[auto_1fr]">
              <GarageSlots key={profile.path} game={game} garage={garage} />
              <div className="@container @7xl:col-start-1 @7xl:row-start-2">
                <CareerPanel key={profile.path + ' career'} garage={garage} />
              </div>
            </div>
          </>
        )}
      </div>
    </Window>
  );
}
