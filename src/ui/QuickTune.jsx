import { nosBoost, sliderValue, unlockInfo } from '../analyze.js';
import { emptyTune } from '../physics/tuning.js';
import { useI18n } from '../i18n/react.js';
import { RangeRow, Window } from './kit.jsx';
import { group } from './tuningControls.js';

export function useLockText() {
  const { t } = useI18n();
  return (dataset, id) => {
    const info = unlockInfo(dataset, id);
    return info ? t('quick.locked', { part: t(`type.${info.type}`), level: info.level }) : t('quick.never');
  };
}

/** Four big sliders for everyone: gearing, suspension, ride height and nitrous. */
export default function QuickTune({ analysis, onTune, extra }) {
  const { t, num } = useI18n();
  const lockText = useLockText();
  const { prep, config } = analysis;
  const cm = (id) => num(sliderValue(analysis, id) * 100, 1);
  const noNos = config.mode === 'drift' || config.mode === 'streetx';

  const controls = [
    { key: 'gearing', ids: [9], low: 'topSpeed', high: 'accel', readout: () => num(sliderValue(analysis, 9), 2) },
    { key: 'suspension', ids: [0, 4, 1, 5], low: 'soft', high: 'hard', readout: () => `${num(sliderValue(analysis, 0), 1)} / ${num(sliderValue(analysis, 4), 1)}` },
    { key: 'lowering', ids: [3, 7], low: 'low', high: 'high', readout: () => `${cm(3)} / ${cm(7)} cm` },
    { key: 'nitrous', ids: [16], low: 'strong', high: 'long', readout: () => t('tune.nosValue', { cap: num(sliderValue(analysis, 16), 1), boost: num(nosBoost(analysis) * 100, 0) }), blocked: noNos ? t('quick.noNos') : null },
  ];

  return (
    <Window title={t('quick.title')}>
      <div className="sheet grid gap-2 @2xl:grid-cols-2">
        {controls.map(({ key, ids, low, high, readout, blocked }) => {
          const g = blocked ? null : group(analysis, ids);
          return (
            <RangeRow
              key={key}
              label={t(`quick.${key}`)}
              readout={g ? readout() : ''}
              value={g?.value}
              min={g?.min}
              max={g?.max}
              onChange={g ? (v) => onTune(g.apply(v)) : undefined}
              low={t(`quick.${low}`)}
              high={t(`quick.${high}`)}
              tip={t(`tip.${key}`)}
              locked={blocked ?? (g ? null : lockText(prep.dataset, ids[0]))}
            />
          );
        })}
      </div>
      <div className="mt-2 grid gap-2">
        {extra}
        <button type="button" className="gbtn text-sm" onClick={() => onTune(() => emptyTune())}>{t('quick.reset')}</button>
      </div>
    </Window>
  );
}
