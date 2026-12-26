import { memo, useId, type ReactNode } from 'react'
import { MoonStar, Sunrise, Waves } from 'lucide-react'
import { CampusHeader } from './Campus'
import { AvatarSlot } from './common'
import { timeOf } from '../domain/time'
import campus from './Campus.module.css'
import styles from './RestScene.module.css'
import lake from './LakeView.module.css'

export function lakeTime(now: number) {
  const hour = Number(timeOf(now).slice(0, 2))
  return hour < 6 || hour >= 20 ? 'night' : hour < 9 ? 'dawn' : hour < 17 ? 'day' : 'dusk'
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
export const LakeView = memo(function LakeView({
  period,
}: {
  period: ReturnType<typeof lakeTime>
}) {
  const night = period === 'night'
  const id = useId()
  return (
    <div className={lake.view} data-time={period} aria-hidden="true">
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={id + 'sky'} x2="0" y2="1">
            <stop stopColor="var(--skyTop)" />
            <stop offset=".65" stopColor="var(--haze)" />
            <stop offset="1" stopColor="var(--glow)" />
          </linearGradient>
          <linearGradient id={id + 'lake'} x2="0" y2="1">
            <stop stopColor="var(--water)" />
            <stop offset="1" stopColor="var(--deep)" />
          </linearGradient>
          <path
            id={id + 'tree'}
            d="M-5 0L-3-42Q-32-39-20-75Q-10-132 0-140Q11-125 20-78Q32-38 3-42L5 0Z"
          />
          <path id={id + 'star'} d="M0-7Q1-1 6 0Q1 1 0 7Q-1 1-6 0Q-1-1 0-7" />
          <pattern id={id + 'windows'} width="31" height="28" patternUnits="userSpaceOnUse">
            <rect width="17" height="16" rx="2" fill="var(--pane)" />
          </pattern>
        </defs>
        <path fill={'url(#' + id + 'sky)'} d="M0 0h1440v530H0z" />
        {night && (
          <g fill="#fff9cf">
            {range(70).map((i) => (
              <use
                key={i}
                href={'#' + id + 'star'}
                transform={
                  'translate(' +
                  ((i * 419) % 1430) +
                  ' ' +
                  (12 + ((i * i * 17) % 372)) +
                  ') scale(' +
                  (0.18 + (i % 7) * 0.1) +
                  ')'
                }
              />
            ))}
          </g>
        )}
        <g transform="translate(922 198)" fill="#fff6cf">
          <circle r="132" opacity=".09" />
          <circle r="95" opacity=".18" />
          {night ? <path d="M26-58A64 64 0 1 0 62 17A53 53 0 0 1 26-58" /> : <circle r="64" />}
        </g>
        <g fill="var(--glow)" opacity=".56">
          <path d="M-12 178q83-23 140-14q47-56 97-19q70-96 148 1q87-22 142 32Z" />
          <path d="M1010 238q55-22 110-17q35-64 116-48q110-114 212 13v52Z" />
          <path d="M455 296q110-16 130-12q35-57 100-14q37-8 67 11l80 15Z" />
        </g>
        <path
          fill="var(--ridge)"
          d="M0 318Q140 252 328 363T681 357T985 350Q1155 269 1440 326V560H0Z"
        />
        <g fill="var(--far)">
          {range(52).map((i) => (
            <ellipse
              key={i}
              cx={i * 29}
              cy={452 + ((i * 31) % 34)}
              rx="48"
              ry={60 + (i % 3) * 14}
            />
          ))}
        </g>
        {[
          [-20, 306, 270],
          [215, 350, 205],
          [966, 344, 190],
          [1130, 286, 254],
          [1350, 320, 160],
        ].map(([x, y, w], i) => (
          <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
            <rect width={w} height="186" fill="var(--block)" />
            <rect x="14" y="16" width={w! - 25} height="150" fill={'url(#' + id + 'windows)'} />
            <path d={'M-12 2H' + (w! + 12) + 'l-35-22H20Z'} fill="var(--grove)" />
          </g>
        ))}
        <g fill="var(--grove)">
          {range(43).map((i) => (
            <use
              key={i}
              href={'#' + id + 'tree'}
              transform={
                'translate(' + i * 36 + ' 523) scale(' + (0.48 + ((i * 17) % 7) * 0.078) + ')'
              }
            />
          ))}
        </g>
        <path d="M0 438Q285 442 491 491T1017 475T1440 435V536H0Z" fill="var(--grove)" />
        <path d="M0 508H1440V900H0Z" fill={'url(#' + id + 'lake)'} />
        <g fill="var(--glow)" opacity=".53">
          {range(31).map((i) => (
            <rect
              key={i}
              x={876 + Math.sin(i * 4) * 37 - i}
              y={513 + i * 10}
              width={40 + ((i * 23) % 110)}
              height={2 + (i % 4)}
              rx="4"
            />
          ))}
        </g>
        <g stroke="var(--glow)" opacity=".45" strokeWidth="3" strokeLinecap="round">
          {range(65).map((i) => (
            <path
              key={i}
              d={
                'M' +
                ((i * 191) % 1440) +
                ' ' +
                (520 + ((i * 101) % 370)) +
                'h' +
                (23 + ((i * 13) % 106))
              }
            />
          ))}
        </g>
        <g fill="var(--grove)">
          <path d="M0 490Q93 574 307 591T422 627L0 634ZM1440 518Q1386 559 1260 572T1200 601L1440 614Z" />
          {[-5, 64, 115, 188, 1270, 1320, 1397, 1440].map((x, i) => (
            <use
              key={x}
              href={'#' + id + 'tree'}
              transform={'translate(' + x + ' 582) scale(' + (1.5 + (i % 3) * 0.82) + ')'}
            />
          ))}
          <path d="M0 696Q102 766 287 771Q431 781 622 900H0ZM1440 675Q1362 789 1236 771Q1082 768 912 900H1440Z" />
        </g>
        {[0, 1].map((i) => (
          <g key={i} transform={i ? 'translate(1440 0) scale(-1 1)' : ''} fill="var(--leaves)">
            {range(28).map((j) => (
              <ellipse
                key={j}
                cx={j * 20}
                cy={772 + Math.sin(j * 31) * 32 + j * 4.4}
                rx="53"
                ry="69"
              />
            ))}
            {range(40).map((j) => (
              <use
                key={j}
                href={'#' + id + 'star'}
                x={(j * 73) % 400}
                y={795 + ((j * 11) % 100)}
                fill="var(--glow)"
                opacity=".8"
              />
            ))}
          </g>
        ))}
      </svg>
    </div>
  )
})

type Props = {
  now: number
  title: string
  heading: string
  morning?: boolean
  inline?: boolean
  summary?: ReactNode
  children: ReactNode
}
export function RestScene({ now, title, heading, morning, inline, summary, children }: Props) {
  if (inline) return <>{children}</>
  const period = morning ? 'dawn' : lakeTime(now)
  const Icon = period === 'night' ? MoonStar : period === 'dawn' ? Sunrise : Waves
  return (
    <div className={campus.page + ' ' + styles.rest + ' ' + lake.page} data-lake={period}>
      <LakeView period={period} />
      <CampusHeader title={title} now={now} />
      <section className={lake.hero} data-summary={!!summary} aria-label="月牙湖">
        <span>
          <Icon size={17} />
          南理工 · 月牙湖
        </span>
        <h2>{heading}</h2>
        <div className={lake.buddy}>
          <AvatarSlot pose={period === 'dawn' ? 'idle' : 'sleepPrep'} />
        </div>
        {summary}
      </section>
      {children}
    </div>
  )
}
