import { useState } from 'react';
import { useI18n } from '../../i18n/react.js';
import { sanitizeConfig, sanitizeSetups, SetupError, setupKey } from '../../state.js';
import { Window } from '../kit.jsx';
import { carName } from '../names.js';

const MAX_IMPORT_BYTES = 1_000_000;

export default function Setups({ game, config, setups, stored, onLoad, onImport, onDelete }) {
  const { t } = useI18n();
  const [message, setMessage] = useState(null);

  const exportJson = () => {
    const data = JSON.stringify({ app: 'nfsu2-dyno', version: 1, current: config, setups }, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `nfsu2-setup-${config.carId}-${config.mode}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage(['setups.exported', { file: link.download }]);
  };

  const importJson = async (event) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new SetupError('error.tooLarge');
      const raw = JSON.parse(await file.text());
      if (raw?.app !== 'nfsu2-dyno') throw new SetupError('error.notOurs');
      const current = sanitizeConfig(game, raw.current);
      const imported = sanitizeSetups(game, raw.setups);
      onImport(current, imported);
      setMessage(['setups.imported', { file: file.name, n: Object.keys(imported).length }]);
    } catch (error) {
      const reason = error instanceof SetupError ? [error.key, error.vars] : error instanceof SyntaxError ? ['error.badJson'] : null;
      setMessage(['setups.failed', { reason, text: error.message }]);
    } finally {
      input.value = '';
    }
  };

  // Translate at render time so that a language switch also updates the message.
  const text = () => {
    const [key, vars] = message;
    return key === 'setups.failed' ? t(key, { msg: vars.reason ? t(...vars.reason) : vars.text }) : t(key, vars);
  };

  const entries = Object.entries(setups).sort(([a], [b]) => a.localeCompare(b));

  return (
    <Window title={t('expert.setups')}>
      <div className="sheet grid gap-3">
        <p className="m-0 text-sm text-soft italic">{t('setups.auto')} {!stored && t('setups.unwritable')}</p>
        <div className="flex flex-wrap items-end gap-3">
          <button type="button" className="gbtn" onClick={exportJson}>{t('setups.export')}</button>
          <label className="grid gap-1 text-sm italic">{t('setups.import')}
            <input type="file" accept=".json,application/json" onChange={importJson} className="max-w-full text-sm file:mr-2 file:min-h-10 file:cursor-pointer file:rounded-lg file:border-2 file:border-soft file:bg-black file:px-3 file:text-white" />
          </label>
        </div>
        {message && <p className="m-0 text-sm text-lime italic" role="status">{text()}</p>}
        <ul className="m-0 grid list-none gap-2 p-0">
          {entries.map(([key, setup]) => {
            const car = game[setup.dataset].cars.find((c) => c.id === setup.carId);
            const name = `${carName(car)} · ${t(`mode.${setup.mode}`)}`;
            return (
              <li key={key} className="flex items-center gap-2">
                <button type="button" className="gbtn min-w-0 flex-1 truncate text-left text-sm" aria-pressed={key === setupKey(config)} onClick={() => onLoad(setup)}>{name}</button>
                <button type="button" className="round" aria-label={t('setups.delete', { name })} onClick={() => onDelete(key)}>×</button>
              </li>
            );
          })}
          {!entries.length && <li className="text-sm text-soft italic">{t('setups.empty')}</li>}
        </ul>
      </div>
    </Window>
  );
}
