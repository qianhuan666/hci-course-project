import { useEffect, useState } from 'react'
import css from './Grove.module.css'
import { movements } from '../../domain/campusCourses'
export function Demonstration({
  id,
  seated,
  still,
}: {
  id: number
  seated: boolean
  still: boolean
}) {
  const [step, set] = useState(0)
  useEffect(() => {
    if (still) return
    const timer = setInterval(() => set((n) => n + 1), 1450)
    return () => clearInterval(timer)
  }, [still])
  const beat = still ? 1 : step % 4
  const pose = id === 16 ? [0, 11, 2, 10][beat]! : beat % 2 ? id : 0
  const right = beat === 3
  const tilt = pose === 14 ? 13 : 0
  const head = pose === 4 ? 18 : pose === 5 ? 12 : 0
  const shrug = pose === 1 || pose === 8 ? 9 : 0
  function arm(side: number) {
    const x = side * 17
    let elbow = [side * 23, 32],
      hand = [side * 27, 55]
    if (pose === 2 || pose === 15) {
      elbow = [side * 45, 9]
      hand = [side * 70, 9]
    }
    if (pose === 10) {
      elbow = [side * 37, 24]
      hand = [side * 44, -6]
    }
    if (pose === 11 || pose === 19 || ((pose === 13 || pose === 14) && side < 0)) {
      elbow = [side * 34, -18]
      hand = [pose === 14 ? 0 : side * 42, -44]
    }
    if (pose === 9 || pose === 12) {
      elbow = [side * 26, 33]
      hand = [-side * 15, 9]
    }
    return (
      <polyline
        key={side}
        points={
          x +
          ',' +
          (8 - (pose === 7 && side < 0 ? 10 : 0)) +
          ' ' +
          elbow.join(',') +
          ' ' +
          hand.join(',')
        }
      />
    )
  }
  return (
    <svg
      role="img"
      viewBox="-85 -62 170 190"
      className={css.demo}
      aria-label={movements[id]![0] + '示范'}
    >
      <ellipse cx="0" cy="115" rx="45" ry="5" fill="#143d4e" opacity=".24" />
      {seated && (
        <path d="M-30 107V50H30V107 M-32 62H32" stroke="#b88655" fill="none" strokeWidth="6" />
      )}
      <g transform={right ? 'scale(-1 1)' : undefined} strokeLinecap="round" strokeLinejoin="round">
        <g fill="none" stroke="#233e5c" strokeWidth="12">
          <path
            d={
              pose === 17
                ? 'M-9 54L-31 66L-28 86'
                : seated
                  ? 'M-8 54L-23 67L-24 108'
                  : pose === 18
                    ? 'M-8 54L-44 108'
                    : 'M-8 54L-15 108'
            }
          />
          <path d={seated ? 'M9 54L23 67L24 108' : 'M9 54L15 108'} />
        </g>
        <g transform={'rotate(' + tilt + ' 0 52) translate(0 ' + -shrug + ')'}>
          <path d="M-19 10Q0 -8 19 10L22 53Q0 62 -22 53Z" fill="#148269" />
          <g stroke="#18987b" strokeWidth="10" fill="none">
            {arm(-1)}
            {arm(1)}
          </g>
          <g
            transform={
              'rotate(' +
              head +
              ' 0 3) translate(' +
              (pose === 6 ? 4 : 0) +
              ' ' +
              (pose === 5 ? 6 : 0) +
              ')'
            }
          >
            <circle cy="-16" r="17" fill="#fbd4ae" />
            <path d="M-17 -17Q-22 -39 3 -34Q20 -33 17 -13L7 -24Q-5 -17 -17 -17" fill="#244352" />
            <g
              transform={'translate(' + (pose === 3 || pose === 12 ? 9 : 0) + ' 0)'}
              fill="#244352"
            >
              <circle cx="-5" cy="-14" r="1.6" />
              <circle cx="5" cy="-14" r="1.6" />
              <path d="M-3 -9Q0 -5 3 -9" fill="none" stroke="#9c5745" strokeWidth="1.5" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  )
}
