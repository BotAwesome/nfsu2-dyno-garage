import { buildBase, DRIVE_NAMES, driveType, installedParts, levelsOf, togglePart, typeParts, TYPES, UNIQUES, withPackage } from '../../physics/build.js';
import { dynoSummary, nodeRpm } from '../../physics/dyno.js';
import { frontWeight } from '../../physics/model.js';
import { useI18n } from '../../i18n/react.js';
import { Tag, Window } from '../kit.jsx';
import { carName } from '../names.js';

function Stock({ game, config }) {
  const { t, num, speed, power, torque } = useI18n();
  const dataset = game[config.dataset];
  const car = dataset.cars.find((c) => c.id === config.carId);
  const stockR = buildBase(car, dataset, new Array(10).fill(0));
  const stock = dynoSummary(stockR);
  const front = frontWeight(stockR) * 100;
  const turbo = [1, 2, 3].map((level) => buildBase(car, dataset, TYPES.map((type) => (type === 'turbo' ? level : 0))).turbo);

  const rows = [
    ['drive', `${DRIVE_NAMES[driveType(car.trans.split)]} (${num(car.trans.split * 100, 0)} %)`, 'file'],
    ['mass', `${num(car.mass * 1000, 0)} kg`, 'file'],
    ['split', `${num(front, 1)} / ${num(100 - front, 1)} %`, 'model'],
    ['rpm', car.rpm.map((r) => num(r, 0)).join(' / '), 'file'],
    ['shiftPoint', `${num(car.rpm[1] - 200, 0)} rpm`, 'exe'],
    ['power', `${power(stock.kw, 1)} ${t('results.at', { rpm: num(stock.kwRpm, 0) })}`, 'exe'],
    ['torque', `${torque(stock.nm, 1)} ${t('results.at', { rpm: num(stock.nmRpm, 0) })}`, 'exe'],
    ['final', num(car.trans.final, 3), 'file'],
    ['gears', car.trans.gears.filter(Boolean).map((g) => num(g, 3)).join(' · '), 'file'],
    ['radius', `${num(car.wheels[0].radius * 1000, 0)} / ${num(car.wheels[2].radius * 1000, 0)} mm`, 'file'],
    ['grip', num(car.tires.dynGrip, 3), 'file'],
    ['steerResp', num(car.tires.steerResp, 3), 'file'],
    ['steering', num(car.steering, 3), 'file'],
    ['drag', num(car.dragK * 1000, 3), 'file'],
    ['downforce', car.downforce.slice(0, 2).map((v) => num(v, 3)).join(' / '), 'file'],
    ['brake', `${num(car.brake[0], 3)} / ${num(car.brake[2], 3)}`, 'file'],
    ['limiter', car.limiter ? speed(car.limiter * 1.609344) : t('data.noLimiter'), 'file'],
  ];

  return (
    <div className="sheet grid gap-3 text-sm">
      <div className="table-scroll cell px-2">
        <table className="data-table">
          <caption className="subtitle text-left">{t('data.stock', { car: carName(car) })}</caption>
          <tbody>
            {rows.map(([key, value, tag]) => (
              <tr key={key}><th scope="row" className="font-normal text-soft">{t(`data.${key}`)}</th><td>{value} <Tag kind={tag} /></td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-scroll cell px-2">
        <table className="data-table text-xs">
          <caption className="py-1 text-left text-soft italic">{t('data.curves')} <Tag kind="file" /></caption>
          <thead>
            <tr>
              <th scope="col">{t('data.rpmColumn')}</th><th scope="col">{t('data.engineColumn')}</th>
              {[1, 2, 3].map((n) => <th key={n} scope="col">{t('data.turboColumn', { n })}</th>)}
              <th scope="col">{t('data.uniqueColumn')}</th>
            </tr>
          </thead>
          <tbody>
            {car.torque.map((nm, i) => (
              <tr key={i}>
                <th scope="row" className="font-normal">{num(nodeRpm(car.rpm, i), 0)}</th>
                <td>{num((nm + car.turbo[i]) * 1000, 0)}</td>
                {turbo.map((curve, k) => <td key={k}>+{num((curve[i] - car.turbo[i]) * 1000, 0)}</td>)}
                <td>+{num(car.unique.turbo[i] * 1000, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** PERF_PART_TU_STAGE_1_TURBO_KIT -> Stage 1 turbo kit. The game ships no other text for them. */
const partName = (internal) => {
  const words = internal.replace(/^PERF_PART_[A-Z]{2}_/, '').replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function Parts({ game, config, onChange }) {
  const { t } = useI18n();
  const dataset = game[config.dataset];
  const owned = config.parts ? new Set(config.parts) : installedParts(dataset, config.levels);
  const toggle = (id, on) => {
    const parts = togglePart(dataset, owned, id, on);
    onChange({ parts, levels: levelsOf(dataset, parts) });
  };
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="subtitle text-base">{t('data.parts')} <Tag kind="file" /></legend>
      <div className="grid items-start gap-2 @lg:grid-cols-2">
        {TYPES.map((type, i) => {
          const ids = typeParts(dataset, i).sort((a, b) => a - b);
          return (
            <details key={type} className="cell px-2">
              <summary className="min-h-9 cursor-pointer py-2 text-sm italic">{t(`type.${type}`)} ({ids.filter((id) => owned.has(id)).length}/{ids.length})</summary>
              {ids.map((id) => (
                <label key={id} className="flex min-h-9 items-center gap-2 text-xs italic">
                  <input type="checkbox" className="size-4 accent-go" checked={owned.has(id)} onChange={(e) => toggle(id, e.target.checked)} />
                  <span lang="en">{partName(game.exe.partNames[id])}</span>
                </label>
              ))}
            </details>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function CarData({ game, config, editing, onChange }) {
  const { t } = useI18n();
  const dataset = game[config.dataset];
  const setLevel = (type, level) => {
    // Exact parts stay exact: only the parts of this package are replaced.
    if (!config.parts) return onChange({ levels: config.levels.map((l, k) => (k === type ? level : l)) });
    const parts = withPackage(dataset, new Set(config.parts), type, level);
    return onChange({ parts, levels: levelsOf(dataset, parts) });
  };
  const hidden = config.mode === 'drag' || config.mode === 'drift' || config.mode === 'streetx';
  return (
    <Window title={t('expert.car')}>
      <div className="grid gap-2">
        <div className="sheet grid gap-3">
          <label className="grid gap-1 text-sm italic">{t('data.dataset')}
            <select value={config.dataset} onChange={(e) => onChange({ dataset: e.target.value })}>
              <option value="original">{t('data.original')}</option>
              <option value="installed">{t('data.installed')}</option>
            </select>
          </label>
          <fieldset className="m-0 border-0 p-0">
            <legend className="subtitle text-base">{t('data.packages')}</legend>
            <div className="grid grid-cols-2 gap-2 @lg:grid-cols-3">
              {TYPES.map((type, i) => (
                <label key={type} className="grid gap-1 text-xs italic">{t(`type.${type}`)}
                  <select value={config.levels[i]} onChange={(e) => setLevel(i, Number(e.target.value))}>
                    {[0, 1, 2, 3].map((level) => <option key={level} value={level}>{t(`level.${level}`)}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </fieldset>
          <Parts game={game} config={config} onChange={onChange} />
          <fieldset className="m-0 border-0 p-0">
            <legend className="subtitle text-base">{t('data.uniques')} <Tag kind="exe" /></legend>
            <div className="grid grid-cols-2 gap-x-3 text-sm @lg:grid-cols-4">
              {UNIQUES.map((key) => (
                <label key={key} className="flex min-h-9 items-center gap-2 italic">
                  <input type="checkbox" className="size-4 accent-go" checked={!!config.uniques[key]} onChange={(e) => onChange({ uniques: { ...config.uniques, [key]: e.target.checked } })} />
                  {t(`type.${key}`)}
                </label>
              ))}
            </div>
            <p className="m-0 text-xs text-soft italic">{t('data.noSuspUnique')}</p>
          </fieldset>
          {!editing && (
            <label className="flex min-h-9 items-start gap-2 text-sm italic">
              <input type="checkbox" className="mt-1 size-4 accent-go" checked={config.sandbox} onChange={(e) => onChange({ sandbox: e.target.checked })} />
              {t('data.sandbox')}
            </label>
          )}
          <p className="m-0 text-xs text-soft italic">
            {t(hidden ? 'data.modeActive' : 'data.modePlain')} {(config.mode === 'drift' || config.mode === 'streetx') && t('data.modeNoNos')}
          </p>
        </div>
        <Stock game={game} config={config} />
      </div>
    </Window>
  );
}
