import { useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { evaluate } from '../../physics/model.js';
import { useI18n } from '../../i18n/react.js';
import { setupKey } from '../../state.js';
import { axis, tip } from '../DynoGraph.jsx';
import { Tag, Window } from '../kit.jsx';
import { usePlayback } from '../usePlayback.js';

export default function TestRun({ analysis, runs, onRuns }) {
  const { t, num, signed, speed } = useI18n();
  const key = `${setupKey(analysis.config)}|${analysis.config.dataset}`;
  const [run, previous] = runs.filter((r) => r.key === key);
  const [playing, setPlaying] = useState(null);
  const progress = usePlayback(playing);

  const start = () => {
    const { R, R0, assembled, config } = analysis;
    const result = evaluate(R, R0, assembled.ranges, config.mode, { record: true });
    const id = performance.now();
    onRuns([{ id, key, ...result.track }, ...runs].slice(0, 12));
    setPlaying(id);
  };

  const shown = run ? run.trace.slice(0, Math.max(2, Math.ceil(run.trace.length * (playing === run.id ? progress : 1)))) : [];
  const delta = run && previous ? run.time - previous.time : null;

  return (
    <Window title={t('run.title')} aside={<Tag kind="model" />}>
      <div className="grid gap-2">
        <button type="button" className="gbtn gbtn-big gbtn-run" onClick={start}>{t('run.start')}</button>
        <p className="m-0 text-xs text-soft italic">{t('run.intro', { track: t(`track.${analysis.config.mode}`) })}</p>
        {!run && <p className="sheet m-0 italic">{t('run.empty')}</p>}
        {run && (
          <div className="sheet grid gap-3">
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 italic" role="status">
              <span className="text-3xl font-semibold text-lime tabular-nums">{num(run.time, 3)} s</span>
              {delta !== null && <span className={delta < -0.0005 ? 'text-go' : delta > 0.0005 ? 'text-red-400' : 'text-soft'}>{t('run.vsPrevious', { v: signed(delta, 3) })}</span>}
              <span className="text-sm text-soft">
                {t('run.summary', { speed: speed(run.endKmh), shifts: run.shifts, spin: num(run.spin, 2) })} {previous && t('run.previousSpin', { v: num(previous.spin, 2) })}
              </span>
            </div>
            <div role="img" aria-label={t('run.speedAria')} className="cell h-52 pr-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="rgb(255 255 255 / 0.14)" />
                  <XAxis dataKey="s" type="number" domain={[0, run.trace.at(-1)?.s ?? 400]} allowDuplicatedCategory={false} {...axis} tickFormatter={(v) => `${num(v, 0)} m`} />
                  <YAxis {...axis} width={40} tickFormatter={(v) => num(speed.value(v), 0)} />
                  <Tooltip {...tip} formatter={(v, n) => [speed(v), n]} labelFormatter={(v) => `${num(v, 0)} m`} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {previous && <Line data={previous.trace} dataKey="kmh" name={t('run.previous')} stroke="#d29b12" strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
                  <Line data={shown} dataKey="kmh" name={`${t('run.this')} (${speed.unit})`} stroke="#c5e86c" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div role="img" aria-label={t('run.rpmAria')} className="cell h-36 pr-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={shown} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="rgb(255 255 255 / 0.14)" />
                  <XAxis dataKey="t" type="number" domain={[0, run.trace.at(-1)?.t ?? 10]} {...axis} tickFormatter={(v) => `${num(v, 0)} s`} />
                  <YAxis {...axis} width={40} domain={[0, Math.ceil(analysis.R.rpm[2] / 1000) * 1000]} tickFormatter={(v) => `${num(v / 1000, 0)}k`} />
                  <Tooltip {...tip} formatter={(v) => [`${num(v, 0)} rpm`]} labelFormatter={(v) => `${num(v, 1)} s`} />
                  <Line dataKey="rpm" stroke="#6cc21f" dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </Window>
  );
}
