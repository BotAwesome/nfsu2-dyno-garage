// The tool's own mark: a dyno gauge running into the red, beside its name in drawn letters, so it
// looks the same with every font. Nothing of it comes from the game or its publisher.

/** Letters on a grid 10 wide and 14 high. */
const LETTERS = {
  D: 'M0 0H7L10 3V11L7 14H0ZM3 3V11H6L7 10V4L6 3Z',
  Y: 'M0 0H3.4L5 4.5L6.6 0H10L6.5 8V14H3.5V8Z',
  N: 'M0 14V0H3L7 8V0H10V14H7L3 6V14Z',
  O: 'M3 0H7L10 3V11L7 14H3L0 11V3ZM4 3L3 4V10L4 11H6L7 10V4L6 3Z',
  G: 'M3 0H10V3H4L3 4V10L4 11H7V9H5V6H10V14H3L0 11V3Z',
  A: 'M0 14V4L4 0H6L10 4V14H7V10H3V14ZM3 7H7V5L5.5 3.5H4.5L3 5Z',
  R: 'M0 0H7L10 3V6L8 8L10.5 14H7.2L5 8.5H3V14H0ZM3 3V5.5H6.5L7 5V3.5L6.5 3Z',
  E: 'M0 0H10V3H3V5.5H8V8.5H3V11H10V14H0Z',
};

const word = (text) => [...text].map((letter, i) => <path key={i} d={LETTERS[letter]} transform={`translate(${i * 12} 0)`} />);

export default function Logo({ label, className = '' }) {
  return (
    <svg className={className} viewBox="0 0 84 28" role="img" aria-label={label}>
      <g transform="translate(0 1.5)">
        <g fill="none" strokeWidth="4">
          <path stroke="#6cc21f" d="M6.22 21.78A11 11 0 0 1 10.16 3.79" />
          <path stroke="#c5e86c" d="M11.15 3.37A11 11 0 0 1 22.43 6.93" />
          <path stroke="#d29b12" d="M23.01 7.69A11 11 0 0 1 24.96 13.04" />
          <path stroke="#d5281d" d="M25 14A11 11 0 0 1 21.78 21.78" />
        </g>
        <path fill="#fff" d="M11.9 12.5 22.3 8.2 15.4 17Z" />
        <circle cx="14" cy="14.6" r="3.2" fill="#fff" />
        <circle cx="14" cy="14.6" r="1.3" fill="#0b0c0b" />
      </g>
      <g transform="translate(36.5 1.2) skewX(-12)" fillRule="evenodd">
        <g fill="#fff">{word('DYNO')}</g>
        <g fill="#c5e86c" transform="translate(0 16.4) scale(0.657)">{word('GARAGE')}</g>
      </g>
    </svg>
  );
}
