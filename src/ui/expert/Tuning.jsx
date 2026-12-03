import { useState } from 'react';
import { nosBoost, sliderValue } from '../../analyze.js';
import { effectiveDrive, nodeRpm, speedAt } from '../../physics/dyno.js';
import { shiftPoints } from '../../physics/model.js';
import { curveValue, emptyTune, GEAR_IDS, moveBar, SLIDERS } from '../../physics/tuning.js';
import { useI18n } from '../../i18n/react.js';
import { ICONS } from '../icons.jsx';
import { RangeRow, Tabs, TabPanel, VBar, Window } from '../kit.jsx';
import { useLockText } from '../QuickTune.jsx';
import { limits, rangeOf } from '../tuningControls.js';
import Glyph from '../Glyph.jsx';

const CATEGORIES = ['ecu', 'turbo', 'drivetrain', 'suspension', 'aero', 'nitrous'];
const ENDS = { 0: ['soft', 'hard'], 4: ['soft', 'hard'], 1: ['soft', 'hard'], 5: ['soft', 'hard'], 2: ['soft', 'hard'], 6: ['soft', 'hard'], 3: ['low', 'high'], 7: ['low', 'high'], 18: ['rear', 'front'], 21: ['less', 'more'], 22: ['less', 'more'], 16: ['strong', 'long'] };

function useSingle(analysis, onTune) {
  const { t, num } = useI18n();
  const lockText = useLockText();
  return (id) => {
    const range = rangeOf(analysis, id);
    const value = sliderValue(analysis, id);
    const readout = () => {
      if (id === 3 || id === 7) return `${num(value * 100, 2)} cm`;
      if (id === 16) return t('tune.nosValue', { cap: num(value, 1), boost: num(nosBoost(analysis) * 100, 0) });
      return num(value, SLIDERS[id].digits);
    };
    const [lo, hi] = range ? limits(range) : [-1, 1];
    const ends = ENDS[id];
    return (
      <RangeRow
        key={id}
        label={t(`slider.${id}`)}
        readout={range ? readout() : ''}
        value={analysis.config.tune.s[id] ?? 0}
        min={lo}
        max={hi}
        onChange={(v) => onTune((tune) => ({ ...tune, s: { ...tune.s, [id]: v } }))}
        low={ends && t(`quick.${ends[0]}`)}
        high={ends && t(`quick.${ends[1]}`)}
        locked={range ? null : lockText(analysis.prep.dataset, id)}
      />
    );
  };
}

function Bars({ analysis, onTune, kind, id }) {
  const { t, num, torque } = useI18n();
  const lockText = useLockText();
  const { prep, assembled, config } = analysis;
  const curve = prep.curves[kind];
  if (!curve) return <p className="sheet m-0 italic"><Glyph name="lock" /> {t('tune.lockedBars', { title: t(`tune.${kind}`), why: lockText(prep.dataset, id) })}</p>;
  return (
    <div className="sheet grid gap-2">
      <p className="subtitle m-0 text-base">{t(`tune.${kind}`)}: {t('tune.perRpm', { unit: torque.unit })}</p>
      <div className="cell grid grid-cols-9 gap-0.5 py-2">
        {curve.map((range, i) => {
          const [lo, hi] = limits(range);
          const rpm = nodeRpm(assembled.R.rpm, i);
          return (
            <VBar
              key={i}
              label={`${num(rpm / 1000, 1)}k`}
              readout={num(torque.value(curveValue(range, config.tune[kind][i]) * 1000), 0)}
              value={config.tune[kind][i]}
              min={lo}
              max={hi}
              onChange={(v) => onTune((tune) => ({ ...tune, [kind]: moveBar(curve, tune[kind], i, v, prep.game.exe.redistribute) }))}
            />
          );
        })}
      </div>
      <p className="m-0 text-xs text-soft italic">{t('tune.barsHint')}</p>
      {Math.abs(assembled.renormNm) > 0.05 && <p className="m-0 text-xs text-amber italic" role="status">{t('tune.renorm', { v: torque(assembled.renormNm, 1) })}</p>}
    </div>
  );
}

/** Gears are shown as speed per gear at redline, like the in-game drivetrain screen. */
function Drivetrain({ analysis, onTune }) {
  const { t, num, speed } = useI18n();
  const lockText = useLockText();
  const single = useSingle(analysis, onTune);
  const { prep, R, config } = analysis;
  const drive = effectiveDrive(R);
  const { up } = shiftPoints(R);

  return (
    <div className="sheet grid gap-2">
      <p className="subtitle m-0">{t('tune.gearRatios')}</p>
      {GEAR_IDS.slice(0, prep.gearCount).map((id, i) => {
        const range = rangeOf(analysis, id);
        const [lo, hi] = range ? limits(range) : [-1, 1];
        return (
          <RangeRow
            key={id}
            label={i === 0 ? t('tune.gearSpeed', { gear: t(`slider.${id}`), unit: speed.unit }) : t(`slider.${id}`)}
            readout={`${num(speed.value(speedAt(R.rpm[1], drive.gears[i], drive) * 3.6), 1)} · ${t('tune.ratio', { v: num(drive.gears[i], 3) })}`}
            // Right means faster, which is a smaller ratio, so the slider is mirrored.
            value={-(config.tune.s[id] ?? 0)}
            min={-hi}
            max={-lo}
            onChange={(v) => onTune((tune) => ({ ...tune, s: { ...tune.s, [id]: -v } }))}
            locked={range ? null : lockText(prep.dataset, id)}
          />
        );
      })}
      {rangeOf(analysis, 9) ? (
        <RangeRow
          label={t('slider.9')}
          readout={num(sliderValue(analysis, 9), 2)}
          value={config.tune.s[9] ?? 0}
          min={limits(rangeOf(analysis, 9))[0]}
          max={limits(rangeOf(analysis, 9))[1]}
          onChange={(v) => onTune((tune) => ({ ...tune, s: { ...tune.s, 9: v } }))}
          low={t('quick.topSpeed')}
          high={t('quick.accel')}
          tip={t('tip.gearing')}
        />
      ) : single(9)}
      <div className="table-scroll cell px-2">
        <table className="data-table text-sm">
          <thead><tr><th scope="col">{t('gears.gear')}</th><th scope="col">{t('gears.ratio')}</th><th scope="col">{t('gears.atRedline')}</th><th scope="col">{t('gears.shift')}</th></tr></thead>
          <tbody>
            {drive.gears.map((g, i) => (
              <tr key={i}>
                <th scope="row">{i + 1}</th>
                <td>{num(g, 3)}</td>
                <td>{speed(speedAt(R.rpm[1], g, drive) * 3.6)}</td>
                <td>{Number.isFinite(up[i]) ? `${num(up[i], 0)} rpm` : t('gears.top')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="m-0 text-xs text-soft italic">{t('tune.gearGap')} {t('gears.final', { v: num(drive.final, 3), r: num(drive.radius * 1000, 0) })}</p>
    </div>
  );
}

export default function Tuning({ analysis, onTune, extra }) {
  const { t } = useI18n();
  const [category, setCategory] = useState('drivetrain');
  const single = useSingle(analysis, onTune);
  const noNos = analysis.config.mode === 'drift' || analysis.config.mode === 'streetx';

  const panel = (ids, note, extra) => (
    <div className="sheet grid gap-2">
      {ids.map(single)}
      <p className="m-0 text-xs text-soft italic">{note} {extra}</p>
    </div>
  );

  const content = {
    ecu: <Bars analysis={analysis} onTune={onTune} kind="ecu" id={23} />,
    turbo: <Bars analysis={analysis} onTune={onTune} kind="turbo" id={24} />,
    drivetrain: <Drivetrain analysis={analysis} onTune={onTune} />,
    suspension: panel([3, 7, 0, 4, 1, 5, 2, 6, 8], t('tune.suspensionNote')),
    aero: panel([21, 22, 18, 19, 20], t('tune.aeroNote')),
    nitrous: noNos ? <p className="sheet m-0 italic">{t('quick.noNos')}</p> : panel([16], t('tune.nosNote')),
  };

  return (
    <Window title={t('tune.title')}>
      <div className="grid gap-2">
        <Tabs idPrefix="tune" label={t('tune.tabs')} value={category} onChange={setCategory} tabs={CATEGORIES.map((id) => ({ id, label: t(`tune.${id}`), icon: ICONS[id] }))} />
        <p className="subtitle cell m-0 py-1 text-center">{t(`tune.${category}`)}</p>
        <TabPanel idPrefix="tune" id={category}>{content[category]}</TabPanel>
      </div>
      <div className="mt-2 grid gap-2">
        {extra}
        <button type="button" className="gbtn text-sm" onClick={() => onTune(() => emptyTune())}>{t('quick.reset')}</button>
      </div>
    </Window>
  );
}
