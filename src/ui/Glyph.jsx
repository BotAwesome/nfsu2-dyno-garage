// The tool's own symbols: solid, cut corners, leaning like the game's italic type. One colour from
// the text around them; the second tone (`two`) takes --icon-accent where the style sheet sets one.

const two = { fill: 'var(--icon-accent, currentColor)', style: { opacity: 'var(--icon-accent-opacity, 0.55)' } };
const line = (width = 3) => ({ fill: 'none', stroke: 'currentColor', strokeWidth: width, strokeLinejoin: 'miter' });

/** A cog with eight teeth around a hole. */
const GEAR = (() => {
  const points = [];
  for (let tooth = 0; tooth < 8; tooth++) {
    for (const [angle, radius] of [[-15, 7.6], [-9, 10.6], [9, 10.6], [15, 7.6]]) {
      const turn = ((tooth * 45 + angle) * Math.PI) / 180;
      points.push(`${(12 + radius * Math.cos(turn)).toFixed(2)} ${(12 + radius * Math.sin(turn)).toFixed(2)}`);
    }
  }
  return `M${points.join('L')}ZM12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2Z`;
})();

const SHAPES = {
  car: (
    <>
      <path d="M2 13l2-2 3-5h9l4 5 2 1v5h-2.500a2.800 2.800 0 0 0-5.400 0H9.900a2.800 2.800 0 0 0-5.400 0H2z" />
      <path {...two} d="M8.200 7.500h3V11H6zM12.500 7.500h2.800L18 11h-5.500z" />
      <path d="M7.200 15.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400ZM16.800 15.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400Z" />
    </>
  ),
  wheel: (
    <>
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 3.500a6.500 6.500 0 1 1 0 13 6.500 6.500 0 0 1 0-13Z" fillRule="evenodd" />
      <path {...two} d="M11 5.500h2V11h5.500v2H13v5.500h-2V13H5.500v-2H11z" />
      <path d="M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z" />
    </>
  ),
  paint: (
    <>
      <path d="M3 3h13v6H3z" />
      <path {...line(2.4)} d="M16 6h4.500v6H11v3" />
      <path {...two} d="M9 15h4v7H9z" />
    </>
  ),
  sticker: (
    <>
      <path d="M3 3h18v11l-7 7H3z" />
      <path {...two} d="M14 21v-7h7z" />
    </>
  ),
  spark: (
    <>
      <path d="m11 2 2.500 6.500L20 11l-6.500 2.500L11 20l-2.500-6.500L2 11l6.500-2.500z" />
      <path {...two} d="m18.500 15 1.200 3 3 1.200-3 1.200-1.200 3-1.200-3-3-1.200 3-1.200z" />
    </>
  ),
  speaker: (
    <>
      <path d="M4 2h16v20H4zM12 10.500a4.800 4.800 0 1 0 0 9.600 4.800 4.800 0 0 0 0-9.600ZM12 4.300a1.900 1.900 0 1 0 0 3.800 1.900 1.900 0 0 0 0-3.800Z" fillRule="evenodd" />
      <path {...two} d="M12 13a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600Z" />
    </>
  ),
  cube: (
    <>
      <path d="m12 2 9 5-9 5-9-5z" />
      <path {...two} d="m3 9 8 4.500V22l-8-4.500z" />
      <path d="m21 9-8 4.500V22l8-4.500z" />
    </>
  ),
  check: <path {...line(4)} d="m4 12.500 5.500 5.500L20 6.500" />,
  cross: <path {...line(4)} d="m5 5 14 14M19 5 5 19" />,
  up: <path d="m12 4 9 10h-5.500v6h-7v-6H3z" />,
  tune: (
    <>
      <path {...two} d="M4.5 2h2v20h-2zM11 2h2v20h-2zM17.500 2h2v20h-2z" />
      <path d="M2.500 13h6v5h-6zM9 5h6v5H9zM15.500 10h6v5h-6z" />
    </>
  ),
  editor: (
    <>
      <path d="M3 2h11l5 5v2.500L10 18.500V22H3zM6 4.500v5h7v-5z" fillRule="evenodd" />
      <path {...two} d="M12 18.500 19.500 11l3 3L15 21.500 11.500 22.500Z" />
    </>
  ),
  telemetry: (
    <>
      <path {...two} d="M3 18h4v4H3zM10 15h4v7h-4zM17 12h4v10h-4z" />
      <path {...line()} d="M2.500 13 8 7.500l5 3.500 8-8" />
    </>
  ),
  flag: (
    <>
      <path {...two} d="M6 3h16v12H6z" />
      <path d="M2.500 2H5v20H2.500zM6 3h4v4H6zM14 3h4v4h-4zM10 7h4v4h-4zM18 7h4v4h-4zM6 11h4v4H6zM14 11h4v4h-4z" />
    </>
  ),
  piston: (
    <>
      <path d="M5 2h14v10H5zM5 4.500V6h14V4.500zM5 8v1.500h14V8z" fillRule="evenodd" />
      <path {...two} d="M10 12h4l1 5H9z" />
      <path d="M12 14.800a3.900 3.900 0 1 0 0 7.800 3.900 3.900 0 0 0 0-7.800Zm0 2.400a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3Z" fillRule="evenodd" />
    </>
  ),
  layers: (
    <>
      <path d="m12 2 10 5-10 5L2 7z" />
      <path {...line(2.6)} d="m2.500 12 9.500 4.800 9.500-4.800M2.500 16.600l9.500 4.800 9.500-4.800" />
    </>
  ),
  gear: <path d={GEAR} fillRule="evenodd" />,
  save: (
    <>
      <path d="M3 3h14l4 4v14H3zM7 3v6h9V3zM6 13v8h12v-8z" fillRule="evenodd" />
      <path {...two} d="M8 15h8v1.800H8zM8 18h8v1.800H8zM12.500 3.800h2.500V8h-2.500z" />
    </>
  ),
  folder: (
    <>
      <path {...two} d="M2 4h7l2 3h10v3H6.500L2 20z" />
      <path d="M7 11h16l-4 10H2.500z" />
    </>
  ),
  bolt: <path d="M13.500 1 4 13.500h6L7.500 23 20 9.500h-7L17.500 1z" />,
  play: <path d="M5 3h3l13 9-13 9H5z" />,
  undo: <path d="M10 2 2 8.500l8 6.500v-4.500h4.500L17 13v3.500L14.500 19H7v3.500h9L21 18v-7l-5-4.500h-6z" />,
  redo: (
    <>
      <path d="M4 10 8 4h7l3 3V3h3v9h-9V9h4l-2-2H9.500L7 10z" />
      <path d="m20 14-4 6H9l-3-3v4H3v-9h9v3H8l2 2h4.500l2.500-3z" />
    </>
  ),
  lock: (
    <>
      <path {...line(2.8)} d="M8 11V6l2-2.500h4L16 6v5" />
      <path d="M4 10h16v12H4zm6.500 3.500v5h3v-5z" fillRule="evenodd" />
    </>
  ),
  unlock: (
    <>
      <path {...line(2.6)} d="M12 11V5l2-2.500h4.500L20.500 5v5.500" />
      <path d="M2 10h14v12H2zm5.500 3.500v5h3v-5z" fillRule="evenodd" />
    </>
  ),
  money: (
    <>
      <path {...two} d="M10.500 1h3v22h-3z" />
      <path {...line(3)} d="M18 5.500H8.500L6.500 7.500V10l2 2h7l2 2v2.500l-2 2H6" />
    </>
  ),
  pin: <path d="M8 2h8l4 5v4l-8 12-8-12V7zm4 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" fillRule="evenodd" />,
  trophy: (
    <>
      <path {...line(2.2)} d="M7 4H3v3l4 4M17 4h4v3l-4 4" />
      <path d="M6 2h12v8l-4 4.500h-4L6 10z" />
      <path {...two} d="M10.500 14h3v4h-3zM7 18h10l1 4H6z" />
    </>
  ),
  link: (
    <>
      <path {...line(2.8)} d="M11 8H6l-3 4 3 4h5" />
      <path {...line(2.8)} d="M13 8h5l3 4-3 4h-5" />
      <path {...two} d="M8 10.500h8v3H8z" />
    </>
  ),
  swap: (
    <>
      <path d="M3 5h11V1.500l8 5.500-8 5.500V9H3z" />
      <path {...two} d="M21 15H10v-3.500L2 17l8 5.500V19h11z" />
    </>
  ),
  trash: (
    <>
      <path d="M9 2h6v2.500h6V8H3V4.500h6z" />
      <path d="M5 9.500h14L17.500 22h-11zm3.500 2.500v7.500h2V12zm5 0v7.500h2V12z" fillRule="evenodd" />
    </>
  ),
  plus: <path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z" />,
  steps: (
    <>
      <path d="M2 3h5v4.500H2zM2 9.800h5v4.500H2zM2 16.500h5V21H2z" />
      <path {...two} d="M9.500 4h12.500v2.500H9.500zM9.500 10.800H19v2.500H9.500zM9.500 17.500H22V20H9.500z" />
    </>
  ),
  copy: (
    <>
      <path {...two} d="M3 2h12v3.500H6.500V16H3z" />
      <path d="M8.500 7.500H21V22H8.500zm3 3V19H18v-8.500z" fillRule="evenodd" />
    </>
  ),
  dice: <path d="M5 2.500h14l2.500 2.500v14L19 21.500H5L2.500 19V5zM6 6v3.500h3.500V6zm8.500 0v3.500H18V6zm-4.250 4.250v3.500h3.500v-3.500zM6 14.500V18h3.500v-3.500zm8.500 0V18H18v-3.500z" fillRule="evenodd" />,
  star: <path d="m12 1.500 3 7 7.500.700-5.700 5 1.700 7.500-6.500-4-6.500 4 1.700-7.500-5.700-5 7.500-.700z" />,
  error: <path d="M8 2h8l6 6v8l-6 6H8l-6-6V8zm.500 4.500-2 2L10 12l-3.500 3.500 2 2L12 14l3.500 3.500 2-2L14 12l3.500-3.500-2-2L12 10z" fillRule="evenodd" />,
  left: <path d="M14 3h5l-8 9 8 9h-5l-8-9z" />,
  right: <path d="M5 3h5l8 9-8 9H5l8-9z" />,
  down: <path d="M4 8h16l-8 10z" />,
};

/** A symbol next to its words; it says nothing by itself, so screen readers skip it. */
export default function Glyph({ name, className = '' }) {
  return (
    <svg className={`glyph ${className}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g transform="translate(2.1 0) skewX(-10)">{SHAPES[name]}</g>
    </svg>
  );
}
