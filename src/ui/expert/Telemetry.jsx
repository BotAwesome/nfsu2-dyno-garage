import { useI18n } from '../../i18n/react.js';
import { Tag, Window } from '../kit.jsx';

function Card({ label, value, sub }) {
  return (
    <div className="cell p-2">
      <div className="text-xs text-soft italic">{label}</div>
      <div className="text-2xl font-semibold text-lime italic tabular-nums">{value}</div>
      {sub && <div className="text-xs text-soft italic">{sub}</div>}
    </div>
  );
}

const balanceKey = (v) => (v < -15 ? 'balance.under' : v > 15 ? 'balance.over' : 'balance.neutral');

export default function Telemetry({ analysis }) {
  const { t, num, signed, speed } = useI18n();
  const { t: model, game, results, config } = analysis;
  const s = (v) => `${num(v, 2)} s`;
  return (
    <>
      <Window title={t('tele.gameTitle')} aside={<Tag kind="exe" />}>
        <div className="sheet grid grid-cols-2 gap-2 @lg:grid-cols-4">
          <Card label={t('results.zero60')} value={s(game.t60)} />
          <Card label={t('results.zero100')} value={s(game.t100)} />
          <Card label={t('tele.quarterMile')} value={s(game.quarter)} sub={t('tele.atFinish', { v: speed(game.quarterKmh) })} />
          <Card label={t('metric.vmax')} value={speed(results.topSpeed * 3.6, 1)} sub={t('tele.rating', { v: num(results.rating, 0) })} />
        </div>
        <p className="mt-2 mb-0 text-xs text-soft italic">{t('tele.gameNote')}</p>
      </Window>
      <Window title={t('tele.title')} aside={<Tag kind="model" />}>
        <div className="sheet grid grid-cols-2 gap-2 @lg:grid-cols-4">
          <Card label={t('metric.t100')} value={s(model.t100)} />
          <Card label={t('metric.t200')} value={s(model.t200)} />
          <Card label={t('metric.quarter')} value={s(model.quarter.time)} sub={t('tele.trap', { v: speed(model.quarter.endKmh) })} />
          <Card label={t('tele.at400')} value={`${model.quarter.gear}/${model.quarter.gearCount}`} sub={t('tele.gear', { g: model.quarter.gear, rpm: num(model.quarter.rpm, 0) })} />
          <Card label={t('metric.t40160')} value={s(model.t40160)} />
          <Card label={t('metric.latG')} value={`${num(model.latG, 2)} G`} sub={t('tele.maxAt100')} />
          {config.mode === 'drag'
            ? <Card label={t('tele.wheelspin')} value={s(model.quarter.spin)} sub={t('tele.shifts', { n: model.quarter.shifts })} />
            : <Card label={t(`track.${config.mode}`)} value={s(model.track.time)} sub={config.mode === 'drift' ? t('tele.driftScore', { v: num(model.driftScore, 0) }) : t('tele.shifts', { n: model.track.shifts })} />}
        </div>
        <div className="sheet mt-2">
          <div className="text-xs text-soft italic">{t('tele.balance')}</div>
          <div className="text-xl font-semibold text-lime italic">{signed(model.bal, 0)} · {t(balanceKey(model.bal))}</div>
          <div aria-hidden="true" className="relative mt-2 h-3 rounded-full" style={{ background: 'linear-gradient(90deg,#8f0d08,#333 40%,#6cc21f 50%,#333 60%,#8f0d08)' }}>
            <span className="absolute -top-1 h-5 w-5 rounded-full border-4 border-[#23251f] bg-white" style={{ left: `calc(${(model.bal + 100) / 2}% - 10px)` }} />
          </div>
        </div>
      </Window>
    </>
  );
}
