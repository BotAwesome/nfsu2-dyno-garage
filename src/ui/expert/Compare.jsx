import { useMemo } from 'react';
import { analyze, nosBoost, sliderValue } from '../../analyze.js';
import { nodeRpm } from '../../physics/dyno.js';
import { curveValue, GEAR_IDS, SINGLE_IDS, SLIDERS } from '../../physics/tuning.js';
import { useI18n } from '../../i18n/react.js';

function useSliderText() {
  const { t, num } = useI18n();
  return (analysis, id, value) => {
    if (id === 3 || id === 7) return `${num(value * 100, 2)} cm`;
    if (id === 16) return t('tune.nosValue', { cap: num(value, 1), boost: num(nosBoost(analysis) * 100, 0) });
    return num(value, SLIDERS[id].digits);
  };
}

/** Before/after table of the optimizer: results and every changed slider. */
export default function Compare({ game, result }) {
  const { t, num, signed, speed, power, torque } = useI18n();
  const sliderText = useSliderText();
  const { a, b } = useMemo(() => ({ a: analyze(game, result.before), b: analyze(game, result.after) }), [game, result]);
  const mode = result.after.mode;

  const seconds = (v, d) => `${num(v, d)} s`;
  const signedSeconds = (d) => `${signed(d, 3)} s`;
  // [label, getter, format, difference format, decimals, better: -1 smaller, 1 larger, 0 neutral]
  const time = (label, get) => [label, get, (v) => seconds(v, 3), signedSeconds, 3, -1];
  const measure = (label, get, unit, digits, better) => [label, get, (v) => unit(v, digits), (d) => signed(unit.value(d), digits), digits, better];
  const metrics = [
    ...(mode === 'drag' ? [] : [time(t(`track.${mode}`), (x) => x.t.track.time)]),
    time(t('metric.quarter'), (x) => x.t.quarter.time),
    measure(t('metric.trap'), (x) => x.t.quarter.endKmh, speed, 1, 1),
    time(t('metric.t100'), (x) => x.t.t100),
    time(t('metric.t200'), (x) => x.t.t200),
    time(t('metric.t40160'), (x) => x.t.t40160),
    measure(t('metric.vmax'), (x) => x.t.vmax, speed, 0, 1),
    [t('metric.latG'), (x) => x.t.latG, (v) => `${num(v, 3)} G`, (d) => signed(d, 3), 3, 1],
    [t('metric.balance'), (x) => x.t.bal, (v) => num(v, 0), (d) => signed(d, 0), 0, 0],
    measure(t('metric.peak'), (x) => x.summary.kw, power, 1, 1),
    measure(t('metric.mid'), (x) => x.midNm, torque, 0, 1),
    ...(mode === 'drift' ? [[t('metric.drift'), (x) => x.t.driftScore, (v) => num(v, 0), (d) => signed(d, 0), 0, 1]] : []),
    time(t('metric.game60'), (x) => x.game.t60),
    time(t('metric.game100'), (x) => x.game.t100),
    time(t('metric.gameQuarter'), (x) => x.game.quarter),
  ];

  const sliders = [];
  for (const id of [...GEAR_IDS, ...SINGLE_IDS]) {
    const before = sliderValue(a, id);
    const after = sliderValue(b, id);
    if (before === null || after === null || Math.abs(before - after) < 5e-4) continue;
    sliders.push({ label: t(`slider.${id}`), before: sliderText(a, id, before), after: sliderText(b, id, after), up: after > before });
  }
  for (const kind of ['ecu', 'turbo']) {
    b.prep.curves[kind]?.forEach((range, i) => {
      const before = curveValue(range, a.config.tune[kind][i]) * 1000;
      const after = curveValue(range, b.config.tune[kind][i]) * 1000;
      if (Math.abs(before - after) < 0.5) return;
      sliders.push({ label: `${t(`tune.${kind}`)} ${num(nodeRpm(b.R.rpm, i), 0)} rpm`, before: torque(before), after: torque(after), up: after > before });
    });
  }

  return (
    <div className="sheet grid gap-3 text-sm">
      <p className="m-0 text-xs text-soft italic">{t('compare.checked', { n: num(result.evals, 0), ms: num(result.ms, 0) })}</p>
      <div className="table-scroll">
        <table className="data-table">
          <caption className="subtitle text-left">{t('compare.title')}</caption>
          <thead><tr><th scope="col">{t('compare.metric')}</th><th scope="col">{t('compare.before')}</th><th scope="col">{t('compare.after')}</th><th scope="col">{t('compare.change')}</th></tr></thead>
          <tbody>
            {metrics.map(([label, get, format, difference, digits, better]) => {
              const x = get(a);
              const y = get(b);
              const d = y - x;
              const significant = Math.abs(d) >= 0.5 * 10 ** -digits;
              const good = significant && better && Math.sign(d) === better;
              const bad = significant && better && !good;
              return (
                <tr key={label}>
                  <th scope="row" className="font-normal">{label}</th>
                  <td className="text-soft">{format(x)}</td>
                  <td>{format(y)}</td>
                  <td className={good ? 'text-go' : bad ? 'text-red-400' : 'text-soft'}>{significant ? difference(d) : '±0'}{good ? ' ✓' : bad ? ' ✗' : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <caption className="subtitle text-left">{t('compare.sliders')} ({sliders.length})</caption>
          <thead><tr><th scope="col">{t('compare.slider')}</th><th scope="col">{t('compare.before')}</th><th scope="col">{t('compare.after')}</th></tr></thead>
          <tbody>
            {sliders.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="font-normal">{row.label}</th>
                <td className="text-soft">{row.before}</td>
                <td className="text-lime">{row.up ? '▲' : '▼'} {row.after}</td>
              </tr>
            ))}
            {!sliders.length && <tr><td colSpan={3} className="text-soft">{t('compare.none')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
