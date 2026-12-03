import { CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dynoCurve } from '../physics/dyno.js';
import { useI18n } from '../i18n/react.js';

export const axis = { stroke: '#b9bdb6', fontSize: 12 };
export const tip = { contentStyle: { background: '#101210', border: '1px solid #5c6058', borderRadius: 8 }, labelStyle: { color: '#f2f3ef' } };

/** Power and torque over engine speed. While a run plays, the curve is drawn up to the current rpm. */
export default function DynoGraph({ analysis, previousCurve, progress }) {
  const { t, num, power, torque } = useI18n();
  const { R } = analysis;
  const [idle, redline, max] = R.rpm;
  const upTo = idle + (max - idle) * progress;
  const running = progress < 1;
  const before = new Map((previousCurve ?? []).map((row) => [row.rpm, row]));
  const rows = dynoCurve(R).map((row) => ({
    rpm: row.rpm,
    power: row.rpm <= upTo ? power.value(row.kw) : undefined,
    torque: row.rpm <= upTo ? torque.value(row.nm) : undefined,
    lastPower: before.has(row.rpm) ? power.value(before.get(row.rpm).kw) : undefined,
    lastTorque: before.has(row.rpm) ? torque.value(before.get(row.rpm).nm) : undefined,
  }));
  const top = Math.max(...dynoCurve(R).map((row) => Math.max(power.value(row.kw), torque.value(row.nm))));
  const ceiling = Math.ceil((top * 1.1) / 100) * 100;
  const live = rows.filter((row) => row.power !== undefined).at(-1);

  return (
    <div>
      {running && live && (
        <div aria-hidden="true" className="grid grid-cols-3 gap-2 pb-2 text-center text-xl font-semibold italic tabular-nums">
          <span className="cell py-1">{num(live.rpm, 0)} rpm</span>
          <span className="cell py-1 text-lime">{num(live.power, 0)} {power.unit}</span>
          <span className="cell py-1 text-amber">{num(live.torque, 0)} {torque.unit}</span>
        </div>
      )}
      <div role="img" aria-label={t('dyno.aria', { power: power(analysis.summary.kw) })} className="h-56 md:h-72 xl:h-[clamp(15rem,calc(100dvh-34rem),24rem)]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 18, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="rgb(255 255 255 / 0.14)" />
            <XAxis dataKey="rpm" type="number" domain={[idle, max]} allowDataOverflow {...axis} tickFormatter={(v) => num(v / 1000, 1) + 'k'} />
            <YAxis domain={[0, ceiling]} {...axis} width={40} />
            {!running && <Tooltip {...tip} formatter={(v, n) => [num(v, 0), n]} labelFormatter={(v) => `${num(v, 0)} rpm`} />}
            <Legend wrapperStyle={{ fontSize: 13, fontStyle: 'italic' }} />
            <ReferenceLine x={redline} stroke="#e0322a" strokeWidth={2} label={{ value: t('dyno.redline'), fill: '#ff6a60', fontSize: 11, position: 'top' }} />
            {previousCurve && <Line dataKey="lastPower" name={`${t('dyno.power')} (${t('dyno.previous')})`} stroke="#c5e86c" strokeOpacity={0.45} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
            {previousCurve && <Line dataKey="lastTorque" name={`${t('dyno.torque')} (${t('dyno.previous')})`} stroke="#d29b12" strokeOpacity={0.45} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
            <Line dataKey="power" name={`${t('dyno.power')} (${power.unit})`} stroke="#c5e86c" strokeWidth={3.5} dot={false} isAnimationActive={false} />
            <Line dataKey="torque" name={`${t('dyno.torque')} (${torque.unit})`} stroke="#d29b12" strokeWidth={3.5} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
