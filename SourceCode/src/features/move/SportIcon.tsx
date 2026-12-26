import type { Sport } from './Move'

const art = {
  walk: (
    <>
      <g fill="#79caae" transform="rotate(-15 17 27)">
        <path d="M9 30C7 18 11 10 19 10S29 24 23 30Z" />
        <path d="M10 35H22V39C22 48 9 47 10 35Z" fill="#ffe5b1" />
      </g>
      <g fill="#ffad64" transform="translate(29 -5) rotate(16 17 27)">
        <path d="M9 30C7 18 11 10 19 10S29 24 23 30Z" />
        <path d="M10 35H22V39C22 48 9 47 10 35Z" fill="#ffe5b1" />
      </g>
    </>
  ),
  run: (
    <>
      <path d="M8 21l9-12q6 10 13 8l8-4 4 9 12 7q4 5-1 11H11Q4 34 8 21Z" fill="#ff9552" />
      <path d="M8 32q17-3 29 2h18q2 6-3 7H10Z" fill="#fff9df" />
      <path d="M39 17l-7 5m11-1-7 5m-9-2-7 6m2-11-9 8" stroke="#fffae0" />
      <path d="M4 15h4M1 9h8" fill="none" />
    </>
  ),
  squat: (
    <g fill="none">
      <circle cx="34" cy="8" r="6" fill="#ffcf99" />
      <path d="M30 15L16 30l19 1 5 13M16 30l-2 12H8M40 44h7" strokeWidth="6" />
      <path d="M33 14l-11 1-10 11 6 8 14-13Z" fill="#72acf0" />
      <path d="M27 18h23" strokeWidth="6" />
      <path d="M27 18h23" stroke="#ffdc9e" strokeWidth="2" />
    </g>
  ),
  'jumping-jack': (
    <g fill="none">
      <path d="M22 16L11 6m27 10L49 6M28 28L15 44m17-16 13 16" strokeWidth="6" />
      <path d="M22 16L11 6m27 10L49 6" stroke="#ffda9b" strokeWidth="2" />
      <circle cx="30" cy="8" r="6" fill="#ffda9b" />
      <path d="M22 12l-5 6 6 4-1 9h16l-1-9 6-4-5-6-8 4Z" fill="#ac91ee" />
      <path d="M8 20l-4-3m8 9H5m47-6 4-3m-8 9h7" stroke="#7b62b2" />
    </g>
  ),
  ball: (
    <g transform="rotate(-25 30 24)">
      <circle cx="30" cy="24" r="20" fill="#ff985c" />
      <path d="M10 24H50M30 4V44M17 9Q31 24 17 39M43 9Q29 24 43 39" fill="none" />
      <path d="M20 15Q22 11 25 10" stroke="#fff6c6" />
    </g>
  ),
  other: (
    <g transform="rotate(-25 30 24)">
      <rect x="3" y="20" width="54" height="8" rx="3" fill="#ffe4a1" />
      <rect x="9" y="9" width="10" height="30" rx="4" fill="#ab9aeb" />
      <rect x="41" y="9" width="10" height="30" rx="4" fill="#ab9aeb" />
      <path d="M13 14v5M45 14v5" stroke="#fff7ce" />
    </g>
  ),
}
export function SportIcon({ kind }: { kind: Sport | 'squat' | 'jumping-jack' }) {
  return (
    <svg
      viewBox="0 0 60 48"
      stroke="#304a41"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {art[kind]}
    </svg>
  )
}
