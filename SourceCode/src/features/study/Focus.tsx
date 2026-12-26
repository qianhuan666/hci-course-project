import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  BookOpen,
  HeartPulse,
  Maximize,
  Minimize,
  ScanFace,
  RotateCw,
  X,
} from 'lucide-react'
import { useApp } from '../../app/state'
import type { StudySession } from '../../domain/model'
import { studySeconds } from '../../domain/selectors'
import { timerText, timeOf } from '../../domain/time'
import { AvatarSlot } from '../../ui/common'
import { Fatigue } from './Fatigue'
import css from './Focus.module.css'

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

function Fullscreen() {
  const [active, setActive] = useState(!!document.fullscreenElement)
  const [failed, setFailed] = useState(false)
  const owned = useRef(false)
  useEffect(() => {
    const sync = () => {
      setActive(!!document.fullscreenElement)
      if (!document.fullscreenElement) owned.current = false
    }
    document.addEventListener('fullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      if (owned.current && document.fullscreenElement)
        void document.exitFullscreen().catch(() => {})
    }
  }, [])
  if (!document.fullscreenEnabled) return null
  async function toggle() {
    try {
      setFailed(false)
      if (document.fullscreenElement) await document.exitFullscreen()
      else {
        await document.documentElement.requestFullscreen()
        owned.current = true
      }
    } catch {
      setFailed(true)
    }
  }
  const label = active ? '退出全屏' : '全屏'
  return (
    <>
      {failed && <span role="status">浏览器暂不支持切换全屏</span>}
      <button onClick={toggle} aria-label={label} title={label}>
        {active ? <Minimize /> : <Maximize />}
      </button>
    </>
  )
}

type Props = {
  study: StudySession
  now: number
  running: boolean
  exit: () => void
  posture: boolean
  togglePosture: () => void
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
  status,
  seat,
  actions,
  backfill,
}: Props) {
  const { state } = useApp()
  const hour = Number(timeOf(now).slice(0, 2))
  const light = hour < 6 || hour >= 19 ? 'night' : hour >= 17 ? 'dusk' : 'day'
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
      data-light={light}
      data-mood={!running ? 'pause' : tired || saved ? 'care' : due ? 'stretch' : 'read'}
    >
      <div className={css.view} aria-hidden="true">
        <div className={css.garden} />
        <div className={css.frame} />
      </div>
      <div className={css.table} aria-hidden="true" />
      <div className={css.top}>
        <button onClick={exit} title="返回学习工具，计时不变">
          <ArrowLeft size={19} />
          退出专注
        </button>
        <span className={css.rotate}>
          <RotateCw size={15} />
          横放手机体验更佳
        </span>
        <Fullscreen />
      </div>
      <div className={css.copy}>
        <span className={css.chip}>
          <BookOpen size={18} />
          本次学习
        </span>
        <strong role="timer" className={css.time} data-long={elapsed.length > 8}>
          {elapsed}
        </strong>
        <h1 title={study.title}>{study.title}</h1>
        <div className={css.reminder}>{status}</div>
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
