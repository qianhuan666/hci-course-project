import { useState, useRef, useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MountainSnow, X } from 'lucide-react'
import { useApp } from '../../app/state'
import {
  campusSites,
  defaultSite,
  studyPlaces,
  skyNames,
  type CameraMode,
} from '../../domain/campusView'
import { readChoice, writeChoice } from '../../app/viewChoices'
import type { Routine } from '../../domain/studio'
import { Scene } from './Scene'
import css from './CampusView.module.css'

export function useChoice<T extends string>(key: string, choices: readonly T[], fallback: T) {
  const [value, set] = useState(() => readChoice(key, choices, fallback))
  return [
    value,
    (next: T) => {
      set(next)
      writeChoice(key, next)
    },
  ] as const
}
export function useCampusView(id: Routine | 'study') {
  const { state } = useApp()
  const study = id === 'study'
  const scope = study ? 'study' : 'studio'
  const [season, chooseSeason] = useChoice(
    scope + '.season',
    ['跟随场景', '晴日', '落雪'] as const,
    '跟随场景',
  )
  const [mode, changeMode] = useChoice<CameraMode>(
    scope + '.motion',
    ['auto', 'fixed', 'light'],
    study ? 'fixed' : 'auto',
  )
  const [room, chooseRoom] = useChoice(
    'study.room',
    studyPlaces.map((p) => p[0]),
    'library',
  )
  const [sky, setSky] = useChoice('study.sky', skyNames, '跟随时间')
  const [pick, choose] = useChoice(
    scope + '.spot',
    ['default', ...campusSites.map((s) => String(s[0]))],
    'default',
  )
  const [reduce, setReduce] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true,
  )
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!media) return
    const update = () => setReduce(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const quiet = reduce || state.preferences.reducedMotion
  const spot = study
    ? studyPlaces.find((p) => p[0] === room)![2]
    : (campusSites.find((s) => String(s[0]) === pick)?.[0] ?? defaultSite[id])
  return {
    study,
    season,
    chooseSeason,
    snow: season === '落雪' || (season === '跟随场景' && study && room === 'snow'),
    room,
    chooseRoom,
    sky,
    setSky,
    mode,
    changeMode,
    pick,
    choose,
    quiet,
    spot,
    light: quiet || mode === 'light',
    fixed: mode === 'fixed',
  }
}
type View = ReturnType<typeof useCampusView>
export function CampusView({
  view,
  paused,
  night,
  sky,
  activity,
  pulse,
  beat,
  step,
}: {
  view: View
  paused: boolean
  night: boolean
  sky?: string
  activity?: Routine
  pulse?: number
  beat?: number
  step?: number
}) {
  return (
    <div
      className={css.world}
      data-campus={view.spot}
      data-sky={sky}
      data-weather={view.snow ? 'snow' : 'clear'}
      data-room={view.study ? view.room : undefined}
      data-camera-mode={view.light ? 'light' : view.fixed ? 'fixed' : 'auto'}
    >
      <Scene
        embedded
        snow={view.snow}
        studying={view.study}
        sky={sky}
        activity={activity}
        pulse={pulse}
        beat={beat}
        step={step}
        fixedView={view.fixed}
        spot={view.spot}
        light={view.light}
        calm={view.study}
        paused={paused}
        night={night}
      />
    </div>
  )
}
export function CampusPicker({
  view,
  children,
  onOpen,
  onClose,
}: {
  view: View
  children?: ReactNode
  onOpen?: () => void
  onClose?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button
        type="button"
        aria-label="校园场景设置"
        title="校园场景设置"
        aria-haspopup="dialog"
        onClick={() => {
          onOpen?.()
          dialog.current?.showModal()
        }}
      >
        <MountainSnow size={20} />
      </button>
      {createPortal(
        <dialog onClose={onClose} aria-label="校园场景设置" className={css.picker} ref={dialog}>
          <header>
            <h2>{view.study ? '自习环境' : '练习环境'}</h2>
            <button aria-label="关闭场景设置" onClick={() => dialog.current?.close()}>
              <X size={19} />
            </button>
          </header>
          {view.study ? (
            <>
              <h3>窗外景色</h3>
              <div className={css.list}>
                {studyPlaces.map(([key, name]) => (
                  <button
                    key={key}
                    aria-pressed={view.room === key}
                    onClick={() => {
                      view.chooseRoom(key)
                      if (key === 'late') {
                        view.setSky('深夜')
                        if (view.mode === 'auto') view.changeMode('fixed')
                      } else if (view.room === 'late') view.setSky('跟随时间')
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <h3>光照</h3>
              <div className={css.list}>
                {skyNames.map((s) => (
                  <button key={s} aria-pressed={view.sky === s} onClick={() => view.setSky(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h3>校园地点</h3>
              <div className={css.list}>
                <button
                  aria-pressed={view.pick === 'default'}
                  onClick={() => view.choose('default')}
                >
                  {view.study ? '默认窗景' : '跟随动作'}
                </button>
                {campusSites.map(([id, name]) => (
                  <button
                    key={id}
                    aria-pressed={view.pick === String(id)}
                    onClick={() => view.choose(String(id))}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </>
          )}
          {view.spot === 18 && <p>和平园为校园地形上的虚拟园景示意。</p>}
          <h3>天气</h3>
          <div className={css.list}>
            {(['跟随场景', '晴日', '落雪'] as const).map((s) => (
              <button key={s} aria-pressed={view.season === s} onClick={() => view.chooseSeason(s)}>
                {s}
              </button>
            ))}
          </div>
          <h3>视角</h3>
          <div className={css.list}>
            {(['auto', 'fixed', 'light'] as const).map((mode, i) => (
              <button
                key={mode}
                aria-pressed={view.mode === mode}
                onClick={() => view.changeMode(mode)}
              >
                {['缓慢运镜', '固定视角', '轻量静景'][i]}
              </button>
            ))}
          </div>
          {view.quiet && <p>已跟随减少动态效果设置，当前使用静景。</p>}
          {children}
          <footer>雪落南理 · Dragon7 · © OpenStreetMap contributors</footer>
          <button className={css.done} onClick={() => dialog.current?.close()}>
            完成
          </button>
        </dialog>,
        document.querySelector('[data-theme]') ?? document.body,
      )}
    </>
  )
}
