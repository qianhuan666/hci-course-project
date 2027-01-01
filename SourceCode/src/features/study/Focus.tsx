import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Eye, EyeOff, ArrowLeft, BookOpen, HeartPulse, ScanFace, RotateCw, X } from 'lucide-react'
import { useApp } from '../../app/state'
import type { StudySession } from '../../domain/model'
import { studySeconds } from '../../domain/selectors'
import { WindowScene } from './WindowScene'
import { timerText } from '../../domain/time'
import { AvatarSlot } from '../../ui/common'
import { Fullscreen } from '../../ui/Fullscreen'
import { Fatigue } from './Fatigue'
import css from './Focus.module.css'
import { campusSky, focusModes } from '../../domain/campusView'
import { CampusView, CampusPicker, useCampusView, useChoice } from '../campus/CampusView'

export function StudySheet({
  children,
  label,
  dismiss,
}: {
  children: ReactNode
  label: string
  dismiss?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.open = true
    return () => dialog.close?.()
  }, [])
  return (
    <dialog
      ref={ref}
      className={css.sheet}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        dismiss?.()
      }}
    >
      {children}
    </dialog>
  )
}

type Props = {
  study: StudySession
  now: number
  running: boolean
  exit: () => void
  posture: boolean
  togglePosture: () => void
  progress?: number
  due: boolean
  status: ReactNode
  seat: ReactNode
  actions: ReactNode
  backfill: ReactNode
}

export function Focus({
  study,
  now,
  running,
  exit,
  posture,
  togglePosture,
  due,
  progress,
  status,
  seat,
  actions,
  backfill,
}: Props) {
  const { state } = useApp()
  const environment = useCampusView('study')
  const [mode, setMode] = useChoice('study.display', focusModes, '标准')
  const auto = mode !== '标准'
  const simple = mode === '极简'
  const sky = environment.sky === '跟随时间' ? campusSky(now) : environment.sky
  const light = sky === '深夜' || sky === '夜晚' ? 'night' : sky === '黄昏' ? 'dusk' : 'day'
  const [idle, setIdle] = useState(false)
  const [interaction, touch] = useState(0)
  const hiding = auto && running && !due && !posture
  function reveal() {
    setIdle(false)
    touch((n) => n + 1)
  }
  useEffect(() => {
    if (!hiding) return
    const timer = setTimeout(() => setIdle(true), 6000)
    return () => clearTimeout(timer)
  }, [hiding, interaction])
  const [tired, setTired] = useState(false)
  const [saved, setSaved] = useState(false)
  const [dismissed, setDismissed] = useState<string>()
  const undoId = state.runtime.pendingUndo?.breakId
  const dialog = useRef<HTMLDialogElement>(null)
  const elapsed = timerText(studySeconds(state, study, now))
  useEffect(() => {
    if (!saved) return
    const timer = window.setTimeout(() => setSaved(false), 3200)
    return () => window.clearTimeout(timer)
  }, [saved])
  return (
    <section
      className={css.room}
      aria-label="学习专注页"
      onPointerDownCapture={reveal}
      onFocusCapture={reveal}
      data-idle={hiding && idle}
      data-light={light}
      data-display={mode}
      data-alert={due || posture || !running}
      data-mood={!running ? 'pause' : tired || saved ? 'care' : due ? 'stretch' : 'read'}
    >
      <WindowScene>
        <CampusView
          view={{ ...environment, fixed: environment.fixed || simple || tired || due || saved }}
          sky={sky}
          paused={!running || simple}
          night={light === 'night'}
        />
      </WindowScene>
      <div className={css.top}>
        <button onClick={exit} title="返回学习工具，计时不变">
          <ArrowLeft size={19} />
          退出专注
        </button>
        <span className={css.rotate}>
          <RotateCw size={15} />
          横放手机体验更佳
        </span>
        <button
          type="button"
          aria-label="自动隐藏控制栏"
          title="6 秒后隐藏控制栏，轻点空白处恢复"
          aria-pressed={auto}
          onClick={() => {
            setMode(auto ? '标准' : '沉浸')
            reveal()
          }}
        >
          {auto ? <EyeOff /> : <Eye />}
        </button>
        <CampusPicker view={environment} onClose={reveal}>
          <h3>专注显示</h3>
          <div role="group" aria-label="专注显示">
            {focusModes.map((m) => (
              <button
                key={m}
                aria-pressed={m === mode}
                onClick={() => {
                  setMode(m)
                  reveal()
                }}
              >
                {m}
              </button>
            ))}
          </div>
          <p>
            {simple
              ? '轻点画面恢复控制栏，必要提醒仍会显示。'
              : auto
                ? '6 秒后自动隐藏控制栏。'
                : '常显计时、任务和控制栏。'}
          </p>
        </CampusPicker>
        <Fullscreen />
      </div>
      <div className={css.copy}>
        <span className={css.chip}>
          <BookOpen size={18} />
          {running ? '本次学习' : '已暂停'}
        </span>
        <strong role="timer" className={css.time} data-long={elapsed.length > 8}>
          {elapsed}
        </strong>
        <h1 title={study.title}>{study.title}</h1>
        <div className={css.reminder}>{status}</div>
        {progress !== undefined && !due && (
          <progress
            className={css.progress}
            aria-label="距离下次提醒的进度"
            value={progress}
            max={1}
          />
        )}
      </div>
      <div className={css.buddy}>
        <AvatarSlot pose="study" />
      </div>
      <div className={css.books} aria-hidden="true" />
      <div className={css.plant} aria-hidden="true" />
      {backfill && dismissed !== undoId && (
        <div className={css.backfill}>
          {backfill}
          <button onClick={() => setDismissed(undoId)}>收起并继续专注</button>
        </div>
      )}
      {saved && (
        <div className={css.saved} role="status">
          已记下感受，学习计时继续。
        </div>
      )}
      <div className={css.dock}>
        {running && (
          <div className={css.tools}>
            <button aria-expanded={posture} onClick={togglePosture}>
              <ScanFace />
              坐姿提示
            </button>
            {seat}
            <button
              aria-haspopup="dialog"
              onClick={() => {
                setSaved(false)
                setTired(true)
                dialog.current?.showModal()
              }}
            >
              <HeartPulse />
              有点累
            </button>
          </div>
        )}
        <div className={css.actions}>{actions}</div>
      </div>
      <dialog
        ref={dialog}
        aria-label="学习疲劳自评"
        className={css.fatigue}
        onClose={() => setTired(false)}
      >
        <h2>
          <HeartPulse />
          学习自评
          <button aria-label="关闭自评" onClick={() => dialog.current?.close()}>
            <X size={20} />
          </button>
        </h2>
        {tired && (
          <Fatigue
            studyId={study.id}
            onDone={(recorded) => {
              dialog.current?.close()
              setSaved(recorded)
            }}
          />
        )}
      </dialog>
    </section>
  )
}
