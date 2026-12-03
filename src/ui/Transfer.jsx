import { useId, useMemo, useState } from 'react';
import { snapshot } from '../analyze.js';
import { useI18n } from '../i18n/react.js';
import { TYPES, UNIQUES } from '../physics/build.js';
import { nodeRpm } from '../physics/dyno.js';
import { isGear, isGraph } from '../physics/menu.js';
import { decimals, needsParts, planTransfer } from '../physics/transfer.js';
import { Window } from './kit.jsx';
import Glyph from './Glyph.jsx';

/** Dyno values of the car before, after, and as it really ends up when set by hand. */
function Results({ before, after, hand }) {
  const { t, num, signed, speed, power, torque } = useI18n();
  const id = useId();
  // The game cuts times off after two digits instead of rounding them.
  const cut = (v) => Math.floor(v * 100) / 100;
  const time = (label, get) => [label, (r) => cut(get(r)), (v) => t('results.sec', { v: num(v, 2) }), (d) => signed(d, 2), 2, -1];
  const unit = (label, get, format, digits) => [label, get, (v) => format(v, digits), (d) => signed(format.value(d), digits), digits, 1];
  const bar = (name, get) => [t('transfer.ratingBar', { name }), (r) => get(r) * 100, (v) => `${num(v, 0)} %`, (d) => signed(d, 0), 0, 1];
  const rows = [
    time(t('results.zero60'), (r) => r.t60),
    time(t('results.zero100'), (r) => r.t100),
    unit(t('results.topSpeed'), (r) => r.vmax, speed, 1),
    unit(t('results.maxTorque'), (r) => r.nm, torque, 1),
    unit(t('results.maxPower'), (r) => r.kw, power, 1),
    bar(t('results.accel'), (r) => r.accel),
    bar(t('results.topSpeed'), (r) => r.top),
    bar(t('results.handling'), (r) => r.handling),
  ];

  return (
    <div className="table-scroll" role="region" aria-labelledby={id} tabIndex={0}>
      <table className="data-table compact">
        <caption id={id} className="sr-only">{t('transfer.titleSave')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('transfer.metric')}</th>
            <th scope="col">{t('transfer.before')}</th>
            <th scope="col">{t('transfer.after')}</th>
            {hand && <th scope="col">{t('transfer.byHand')}</th>}
            <th scope="col">{t('transfer.change')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, get, format, difference, digits, better]) => {
            const x = get(before);
            const y = get(after);
            const d = y - x;
            const significant = Math.abs(d) >= 0.5 * 10 ** -digits;
            const good = significant && Math.sign(d) === better;
            return (
              <tr key={label}>
                <th scope="row" className="font-normal">{label}</th>
                <td className="text-soft">{format(x)}</td>
                <td className="text-lime">{format(y)}</td>
                {hand && <td>{format(get(hand))}</td>}
                <td className={!significant ? 'text-soft' : good ? 'text-go' : 'text-red-400'}>{significant ? `${difference(d)} ${good ? '✓' : '✗'}` : '±0'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Texts that belong to a slider as the game's menu writes it. Numbers keep the game's decimal point. */
function useMenuText(metric, rpm) {
  const { t, num } = useI18n();
  const unit = (id) => {
    if (id === 3 || id === 7) return metric ? 'cm' : 'in';
    if (isGear(id)) return metric ? 'km/h' : 'mph';
    if (isGraph(id)) return metric ? 'Nm' : 'ft-lbs';
    return id === 16 ? 's' : '';
  };
  return {
    value: (id, v) => v.toFixed(isGraph(id) ? 1 : decimals(id)),
    name: (id, bar) => {
      if (isGraph(id)) return t('transfer.barName', { n: bar + 1, rpm: num(nodeRpm(rpm, bar), 0) });
      return unit(id) ? `${t(`menu.${id}`)} (${unit(id)})` : t(`menu.${id}`);
    },
  };
}

function Values({ page, text }) {
  const { t } = useI18n();
  const id = useId();
  const graph = page.rows.some((row) => isGraph(row.id));
  return (
    <div className="table-scroll" role="region" aria-labelledby={id} tabIndex={0}>
      <table className="data-table">
        <caption id={id} className="sr-only">{t('transfer.pageValues', { page: t(`menu.page.${page.key}`) })}</caption>
        <thead>
          <tr>
            <th scope="col">{t(graph ? 'transfer.bar' : 'transfer.slider')}</th>
            <th scope="col">{t('transfer.now')}</th>
            <th scope="col">{t('transfer.target')}</th>
          </tr>
        </thead>
        <tbody>
          {page.rows.map((row) => (
            <tr key={`${row.id}.${row.bar}`} className={row.changed ? '' : 'text-soft'}>
              <th scope="row" className="font-normal">{text.name(row.id, row.bar)}</th>
              <td className="text-soft">{row.before === null ? t('transfer.new') : text.value(row.id, row.before)}</td>
              <td className={row.changed ? 'font-semibold text-lime' : ''}>
                {text.value(row.id, row.target)}
                {!row.exact && <span className="block text-xs font-normal text-amber">{t('transfer.reach', { v: text.value(row.id, row.reached) })}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Presses({ page, text }) {
  const { t } = useI18n();
  if (!page.steps.length) return <p className="m-0 text-soft italic">{t('transfer.nothing')}</p>;
  const keyOf = (step) => {
    if (step.key === 'Z') return null;
    if (isGraph(step.id)) return step.key === 'R' ? ['▲', 'transfer.keyUp'] : ['▼', 'transfer.keyDown'];
    return step.key === 'R' ? ['+', 'transfer.keyPlus'] : ['−', 'transfer.keyMinus'];
  };
  return (
    <>
      <p className="m-0 font-semibold italic">{t('transfer.press')}</p>
      <ol className="m-0 grid list-decimal gap-1 pl-7">
        {page.steps.map((step, i) => {
          const key = keyOf(step);
          const whole = step.key === 'Z' && isGraph(step.id);
          return (
            <li key={i}>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{whole ? t(`menu.page.${page.key}`) : text.name(step.id, step.bar)}:</span>
                {key ? (
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <kbd className="keycap" title={t(key[1])}>{key[0]}</kbd>
                    <span className="sr-only">{t(key[1])}</span>
                    {step.toEnd ? t('transfer.untilStop') : t('transfer.times', { n: step.count })}
                  </span>
                ) : (
                  <span className="font-semibold">{t('menu.reset')}</span>
                )}
                {!whole && <span className="text-lime tabular-nums">{t('transfer.then', { v: text.value(step.id, step.value) })}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function PartChanges({ game, from, to }) {
  const { t } = useI18n();
  const items = [];
  TYPES.forEach((type, i) => {
    const part = t(`type.${type}`);
    if (from.levels[i] !== to.levels[i]) {
      const level = (v) => t(`level.${Math.round(v)}`);
      items.push(t('transfer.partLevel', { part, from: level(from.levels[i]), to: level(to.levels[i]) }));
    }
  });
  if (!items.length && needsParts(game, { ...from, uniques: {} }, { ...to, uniques: {} })) {
    items.push(t('transfer.partSingle', { part: t('car.upgrades') }));
  }
  for (const type of UNIQUES) {
    if (!!from.uniques[type] !== !!to.uniques[type]) {
      items.push(t(to.uniques[type] ? 'transfer.uniqueOn' : 'transfer.uniqueOff', { part: t(`type.${type}`) }));
    }
  }
  return (
    <div className="cell p-3">
      <p className="m-0 font-semibold text-amber italic">{t('transfer.parts')}</p>
      <ul className="mt-1 mb-0 pl-5">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
  );
}

function Guide({ game, from, to, plan, metric, saved }) {
  const { t } = useI18n();
  const text = useMenuText(metric, plan.start.R.rpm);
  const inexact = plan.pages.reduce((n, page) => n + page.rows.filter((row) => !row.exact).length, 0);
  const reset = t('menu.reset');
  const intro = { menu: t('menu.performance'), set: t(`menu.set.${to.config.mode}`) };
  return (
    <div className="grid gap-2 text-sm">
      <div className="sheet grid gap-1">
        <p className="m-0">{t(saved ? 'transfer.start' : 'transfer.startFree', intro)}</p>
        <p className="m-0">{t('transfer.order')}</p>
        {plan.reparts && <p className="m-0 text-amber">{t('transfer.reparts', { reset })}</p>}
        <p className="m-0 text-lime italic">{inexact ? t('transfer.close.values', { n: inexact }) : t('transfer.exact')} {t('transfer.presses', { n: plan.presses })}</p>
      </div>
      {plan.reparts && <PartChanges game={game} from={from.config} to={to.config} />}
      <div className="grid items-start gap-2 @3xl:grid-cols-2">
        {plan.pages.map((page) => (
          <section key={page.key} className="sheet grid gap-2">
            <h3 className="subtitle m-0">{t(`menu.page.${page.key}`)}</h3>
            {(page.key === 'ecu' || page.key === 'turbo') && <p className="m-0 text-xs text-soft italic">{t('transfer.curveHint', { reset })} {t('transfer.curveValues')}</p>}
            {page.key === 'nitrous' && <p className="m-0 text-xs text-soft italic">{t('transfer.nosHint')}</p>}
            <Values page={page} text={text} />
            <Presses page={page} text={text} />
          </section>
        ))}
      </div>
      <p className="m-0 px-1 text-xs text-soft italic">{t('transfer.proof')}</p>
    </div>
  );
}

/**
 * Before and after of a tuning, and on request the way to set it in the game by hand.
 * `from` is { config, bytes } of the car as it is now, `to` the same for the wanted setup.
 */
export default function Transfer({ game, from, to, metric, saved }) {
  const { t } = useI18n();
  const signature = JSON.stringify([from, to, metric]);
  const [open, setOpen] = useState(false);
  const [worked, setWorked] = useState(null); // { signature, plan } or { signature, error }
  const before = useMemo(() => snapshot(game, from.config), [signature]);
  const after = useMemo(() => snapshot(game, to.config), [signature]);
  const current = open && worked?.signature === signature ? worked : null;
  const hand = useMemo(() => (current?.plan ? snapshot(game, current.plan.result) : null), [current]);

  const work = () => {
    // A short pause lets the browser draw the busy state.
    setTimeout(() => {
      try {
        setWorked({ signature, plan: planTransfer(game, from, to, metric) });
      } catch (error) {
        setWorked({ signature, error: error.message });
      }
    }, 30);
  };
  const toggle = () => {
    if (!open) work();
    setOpen(!open);
  };
  const stale = open && worked && worked.signature !== signature;

  return (
    <Window title={t(saved ? 'transfer.titleSave' : 'transfer.titleFree')}>
      <div className="grid gap-2">
        <div className="sheet"><Results before={before} after={after} hand={hand} /></div>
        <button type="button" className="gbtn gbtn-big" aria-expanded={open} onClick={toggle}><Glyph name="steps" /> {t(open ? 'transfer.close' : 'transfer.open')}</button>
        {stale && <button type="button" className="gbtn gbtn-auto" onClick={work}><Glyph name="redo" /> {t('transfer.update')}</button>}
        <p className="m-0 text-center text-sm text-lime italic empty:hidden" role="status">
          {open && !worked ? t('transfer.busy') : current?.error ? t('transfer.failed', { msg: current.error }) : ''}
        </p>
        {current?.plan && <Guide game={game} from={from} to={to} plan={current.plan} metric={metric} saved={saved} />}
      </div>
    </Window>
  );
}
