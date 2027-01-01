import { useEffect, useRef, useState } from 'react'
import { places } from '../../domain/campusSession'
import css from './Grove.module.css'

export function Scene({
  embedded = false,
  snow = true,
  studying = false,
  sky,
  activity,
  beat,
  step,
  fixedView,
  spot,
  pulse = 0,
  breathing = 0,
  route = -1,
  position = 0,
  paused = false,
  preview = true,
  calm = false,
  light,
  night = false,
  children,
}: {
  embedded?: boolean
  snow?: boolean
  studying?: boolean
  sky?: string
  activity?: string
  beat?: number
  step?: number
  fixedView?: boolean
  pulse?: number
  breathing?: number
  spot: number
  route?: number
  position?: number
  paused?: boolean
  preview?: boolean
  calm?: boolean
  light: boolean
  night?: boolean
  children?: React.ReactNode
}) {
  const [locked, freeze] = useState(false)
  const fixed = fixedView ?? locked
  const ref = useRef<HTMLIFrameElement>(null)
  const [status, set] = useState<'loading' | 'ready' | 'slow' | 'lost'>('loading')
  useEffect(() => {
    if (light) return
    set('loading')
    const timeout = setTimeout(() => set('lost'), 15000)
    function message(e: MessageEvent) {
      if (e.source !== ref.current?.contentWindow || e.data?.type !== 'campus-world') return
      const result = e.data.event
      if (result === 'ready' || result === 'lost' || result === 'slow') {
        clearTimeout(timeout)
        set(result)
      }
    }
    window.addEventListener('message', message)
    return () => {
      clearTimeout(timeout)
      window.removeEventListener('message', message)
    }
  }, [light])
  function sync() {
    ref.current?.contentWindow?.postMessage(
      {
        type: 'campus-view',
        spot,
        route,
        preview,
        snow,
        studying,
        calm,
        fixed,
        position,
        sky,
        activity,
        beat,
        step,
        paused: paused && status === 'ready',
        night,
        flakes: breathing === 2 ? 2 : 1,
        pulse,
      },
      '*',
    )
  }
  useEffect(sync, [
    spot,
    route,
    position,
    paused,
    night,
    status,
    pulse,
    breathing,
    sky,
    activity,
    beat,
    step,
    preview,
    snow,
    studying,
    calm,
    fixed,
  ])
  const show = !light && (status === 'ready' || status === 'loading')
  return (
    <div
      className={embedded ? undefined : css.scene}
      data-render={light ? 'light' : status}
      data-place={spot}
      data-drift={!light && !show && !fixed && !paused ? '' : undefined}
    >
      <svg
        data-weather={snow ? 'snow' : 'clear'}
        className={css.forest}
        viewBox="0 0 800 400"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden
      >
        <circle cx="598" cy="104" r="48" fill="#ffefc7" />
        <path d="M0 260 Q200 88 375 236 T800 154V400H0" fill="#668699" />
        {Array.from({ length: 21 }, (_, i) => (
          <g
            key={i}
            transform={
              'translate(' +
              i * 40 +
              ' ' +
              (180 + Math.sin(i * 5) * 38) +
              ') scale(' +
              ((i % 3) * 0.36 + 0.6) +
              ')'
            }
          >
            <path
              d="M-44 114L-15 64H-34L-10 30H-22L0 -26L22 30H10L34 64H15L44 114Z"
              fill="#304e60"
            />
            <path d="M-22 30L0 -26L22 30L2 16Z M-34 64L-14 34L13 50L-10 46Z" fill="#deeced" />
          </g>
        ))}
        <path fill="#b3ced9" d="M0 302Q100 269 440 309T800 286V400H0Z" />
        <path fill="#e7f2fa" d="M210 400L404 303L462 303L616 400Z" />
      </svg>
      {show && (
        <iframe
          ref={ref}
          tabIndex={-1}
          title="雪落南理三维校园"
          sandbox="allow-scripts"
          onLoad={sync}
          src="./campus-snow.html"
          style={{ opacity: status === 'ready' ? 1 : 0 }}
        />
      )}
      {!embedded && (
        <div className={css.badge}>
          {places[[6, 2, 4, 3, 11].indexOf(spot)]} ·{' '}
          {light
            ? '静景'
            : status === 'ready'
              ? '雪落南理'
              : status === 'loading'
                ? '布置雪景中…'
                : '已切换轻量景'}
        </div>
      )}
      {!light && !embedded && (
        <button type="button" className={css.angle} onClick={() => freeze(!fixed)}>
          {fixed ? '恢复运镜' : '固定视角'}
        </button>
      )}
      {children}
      {!embedded && <small className={css.credit}>Dragon7 · © OpenStreetMap contributors</small>}
    </div>
  )
}
