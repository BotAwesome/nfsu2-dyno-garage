import { MODES } from '../physics/model.js';
import { useI18n } from '../i18n/react.js';
import { ICONS } from './icons.jsx';

/** The race type, as one flat row above the work it changes. */
export default function ModeBar({ mode, onMode }) {
  const { t } = useI18n();
  return (
    <div className="window grid gap-1 p-2">
      <div role="group" aria-label={t('car.race')} className="flex flex-wrap gap-2 max-md:gap-1">
        {MODES.map((id) => (
          <button type="button" key={id} className="gbtn flex min-w-min! flex-auto items-center justify-center gap-2 px-3 py-1 text-sm max-md:basis-0 max-md:flex-col max-md:gap-0.5 max-md:px-0.5 max-md:text-[0.72rem] [&>svg]:h-5 [&>svg]:w-8 [&>svg]:flex-none" aria-pressed={mode === id} onClick={() => onMode(id)}>
            {ICONS[id]}
            <span>{t(`mode.${id}`)}</span>
          </button>
        ))}
      </div>
      <p className="m-0 text-center text-xs text-lime italic">{t(`modeHint.${mode}`)}</p>
    </div>
  );
}
