import { useI18n } from '../i18n/react.js';
import { Window } from './kit.jsx';

/** The "Dyno Results" screen: current, previous and first run, plus the three rating bars. */
export default function DynoResults({ history, stale, running }) {
  const { t, num, speed, power, torque } = useI18n();
  const columns = [
    ['current', history?.current, 'text-lime'],
    ['previous', history?.previous, 'text-white'],
    ['first', history?.first, 'text-amber'],
  ];
  // The game cuts times off after two digits instead of rounding them.
  const sec = (v) => t('results.sec', { v: num(Math.floor(v * 100) / 100, 2) });
  const rows = [
    ['zero60', (run) => sec(run.t60)],
    ['zero100', (run) => sec(run.t100)],
    ['topSpeed', (run) => speed(run.vmax, 1)],
    ['maxTorque', (run) => <>{torque(run.nm, 1)}<br />{t('results.at', { rpm: num(run.nmRpm, 0) })}</>],
    ['maxPower', (run) => <>{power(run.kw, 1)}<br />{t('results.at', { rpm: num(run.kwRpm, 0) })}</>],
  ];
  const bars = [['accel', 'accel'], ['topSpeed', 'top'], ['handling', 'handling']];
  const shown = running ? history?.previous ?? null : history?.current;

  return (
    <Window title={t('results.title')}>
      <div className="sheet px-1 py-1">
        <table className="results">
          <thead>
            <tr>
              <td />
              {columns.map(([key, , tone]) => <th key={key} scope="col" className={tone}>{t(`results.${key}`)}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(([key, value]) => (
              <tr key={key}>
                <th scope="row">{t(`results.${key}`)}</th>
                {columns.map(([column, run, tone]) => (
                  <td key={column} className={tone}>
                    {column === 'current' && running ? <span className="pulse">…</span> : run ? value(run) : t('results.na')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 grid gap-2 @md:grid-cols-3">
        {bars.map(([label, key]) => (
          <div key={key} className="sheet">
            <div className="mb-2 text-sm font-semibold uppercase italic">{t(`results.${label}`)}</div>
            <div className="rating mr-2" role="meter" aria-label={t(`results.${label}`)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((shown?.[key] ?? 0) * 100)}>
              <span style={{ width: `${(shown?.[key] ?? 0) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <p className={`mt-2 mb-0 px-1 text-sm italic ${stale ? 'text-amber' : 'text-soft'}`} role="status">
        {!history ? t('results.empty') : stale ? t('results.stale') : t('results.note')}
      </p>
    </Window>
  );
}
