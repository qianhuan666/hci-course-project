import { createPortal } from 'react-dom'
import { currentStudy } from '../../domain/selectors'
import { CameraGuide } from '../../ui/CameraGuide'
import { missingPart, regions } from '../../domain/framing'
import { carePriority } from '../../domain/selectors/health'
import { usePauseCameraForChat } from '../ai/Assistant'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Camera,
  CameraOff,
  Eye,
  Leaf,
  Pause,
  PenLine,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  X,
} from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { PostureTracker, changeSeconds, type Outline, type PostureView } from '../../domain/posture'
import type { CameraFailure } from '../../ports'
import styles from './Posture.module.css'

type PauseReason = 'writing' | 'paused' | 'hidden'
type Mode = 'intro' | 'live' | PauseReason | CameraFailure
const offline = {
  intro: '用自己舒适的坐姿做参考',
  writing: '正在书写，已暂停提示',
  paused: '坐姿提示已暂停',
  hidden: '页面已离开前台，坐姿提示已暂停',
  denied: '未获得摄像头权限',
  model: '本机姿态模型加载失败，请重试',
  unavailable: '相机或本地模型不可用',
}
const messages = {
  lost: '暂时看不清',
  steadying: '请保持舒适姿势约 1 秒',
  ready: '取景清晰，可以设为参考',
  watching: '参考姿势已保存',
  changed: '和刚才的姿势有变化',
}

function Silhouette({ outline, reference = false }: { outline: Outline; reference?: boolean }) {
  const { head, left, right } = outline
  const x = (left.x + right.x) * 500,
    y = (left.y + right.y) * 500
  const radius = Math.abs(right.x - left.x) * 180
  return (
    <g className={reference ? styles.reference : styles.current}>
      <ellipse cx={head.x * 1000} cy={head.y * 1000} rx={radius} ry={radius * 1.5} />
      <path
        d={[
          'M',
          left.x * 1000,
          left.y * 1000,
          'L',
          right.x * 1000,
          right.y * 1000,
          'M',
          x,
          y,
          'L',
          head.x * 1000,
          head.y * 1000,
        ].join(' ')}
      />
      {[head, left, right].map((p, i) => (
        <circle key={i} cx={p.x * 1000} cy={p.y * 1000} r="10" />
      ))}
    </g>
  )
}

export default function Posture({ close }: { close: () => void }) {
  const { services, state, send } = useApp()
  const study = currentStudy(state)
  const priority = carePriority(state, useNow())
  const suppress = priority === 'quiet' || priority === 'study' || priority === 'night'
  const [tracker] = useState(() => new PostureTracker())
  const [mode, setMode] = useState<Mode>('intro')
  const [view, setView] = useState<PostureView>()
  const [expanded, setExpanded] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const panel = useRef<HTMLElement>(null)
  const session = useRef<AbortController | null>(null)
  const release = useCallback(() => {
    session.current?.abort()
    session.current = null
    tracker.interrupt()
  }, [tracker])
  const pause = useCallback(
    (reason: PauseReason) => {
      release()
      setView(undefined)
      setMode(reason)
      setExpanded(false)
    },
    [release],
  )
  usePauseCameraForChat(() => {
    if (!session.current) return false
    pause('paused')
    return true
  })
  useEffect(() => {
    const hide = () => {
      if (session.current) pause('hidden')
    }
    const visibility = () => {
      if (document.hidden) hide()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', hide)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide)
      release()
      tracker.reset()
    }
  }, [pause, release, tracker])

  const [issue, setIssue] = useState('')
  function start() {
    const element = video.current
    if (!element || session.current || document.hidden) return
    const controller = new AbortController()
    session.current = controller
    setMode('live')
    setView(undefined)
    const fail = (reason: CameraFailure) => {
      if (controller.signal.aborted) return
      release()
      setMode(reason)
      setView(undefined)
    }
    const camera = services.postureCamera(element)
    void camera
      .start(
        controller.signal,
        (points, at) => {
          if (controller.signal.aborted) return
          const aspect = element.videoHeight / (element.videoWidth || 1)
          setIssue(missingPart(points, regions.posture, 0.65))
          setView(tracker.update(points, at, aspect))
        },
        fail,
      )
      .catch(() => fail('unavailable'))
  }

  function calibrate() {
    const reference = tracker.calibrate(performance.now())
    if (!reference) return
    setView({ phase: 'watching', current: view?.current, reference })
    setExpanded(false)
  }
  function reset() {
    tracker.reset()
    setView(undefined)
    setExpanded(true)
  }
  const live = mode === 'live'
  const preview = live && (!view?.reference || expanded)
  useEffect(() => {
    if (preview && window.matchMedia('(max-width: 740px)').matches)
      panel.current?.scrollIntoView({ block: 'start' })
  }, [preview])
  const changed = live && !suppress && view?.phase === 'changed'
  const [notice, showNotice] = useState(false)
  const lastNotice = useRef(-Infinity)
  useEffect(() => {
    if (!changed) {
      showNotice(false)
      return
    }
    // Recheck on fresh camera frames only. A frozen feed cannot repeat a stale alert.
    const now = performance.now()
    if (now - lastNotice.current < 60000) return
    lastNotice.current = now
    showNotice(true)
  }, [changed, view])
  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => showNotice(false), 10000)
    return () => window.clearTimeout(timeout)
  }, [notice])
  const paused = mode === 'paused' || mode === 'writing' || mode === 'hidden'
  const title =
    mode === 'live' && suppress && view?.reference
      ? '坐姿提示暂缓 · 相机仍在运行'
      : mode === 'live'
        ? view
          ? messages[view.phase]
          : '正在准备相机和本地模型…'
        : offline[mode]
  return (
    <section
      className={styles.panel}
      ref={panel}
      aria-label="坐姿提示"
      data-changed={changed}
      data-preview={preview}
    >
      {changed &&
        notice &&
        createPortal(
          <aside className={styles.notice} role="alert" aria-label="坐姿变化提醒">
            <div className={styles.line}>
              <strong>
                <Leaf size={18} />
                坐姿有变化
              </strong>
              <button aria-label="收起坐姿提醒" onClick={() => showNotice(false)}>
                <X size={18} />
              </button>
            </div>
            <p>{view.cue}</p>
            <div className={styles.actions}>
              <button className="secondary" onClick={() => pause('writing')}>
                书写中，暂停提示
              </button>
              <button onClick={() => showNotice(false)}>知道了</button>
            </div>
          </aside>,
          document.body,
        )}
      <div className={styles.visual} aria-hidden={!preview}>
        <video ref={video} autoPlay playsInline muted aria-label="坐姿镜像预览" />
        {preview && !view?.current && <CameraGuide lost={!!view} />}
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          {view?.reference && <Silhouette outline={view.reference} reference />}
          {view?.current && <Silhouette outline={view.current} />}
        </svg>
      </div>
      <div className={styles.info}>
        <div className={styles.line}>
          <div className={styles.label}>
            {changed ? <Leaf size={20} /> : live ? <ScanFace size={20} /> : <CameraOff size={19} />}
            坐姿提示
            {live && <small className={styles.live}>{view ? '相机已开启' : '正在开启相机'}</small>}
          </div>
          <button
            className={styles.close}
            aria-label="关闭坐姿提示"
            onClick={() => {
              release()
              tracker.reset()
              close()
            }}
          >
            <X size={18} />
            关闭
          </button>
        </div>
        <strong role="status">{title}</strong>
        {live && !suppress && view?.cue && (
          <>
            <p>{view.cue}</p>
            {study && (
              <button
                className="secondary"
                onClick={() => {
                  send({ type: 'adjustment', studyId: study.id })
                  reset()
                }}
              >
                记录已调整并重新校准
              </button>
            )}
            <small>自愿记录，仅在本机保存调整时间，可在健康成长报告中删除。</small>
          </>
        )}
        {live ? (
          <>
            {view?.phase === 'lost' && (
              <p>{issue || '请让脸和双肩完整入框，移开遮挡。'} 看不清时暂停比较。</p>
            )}
            {view?.reference ? (
              <>
                {expanded && <p>黄色虚线是本人参考，绿色实线是当前轮廓。移动设备后请重新校准。</p>}
                <div className={styles.actions}>
                  <button
                    className="secondary"
                    aria-expanded={expanded}
                    onClick={() => setExpanded(!expanded)}
                  >
                    <Eye size={16} />
                    {expanded ? '收起取景' : '查看'}
                  </button>
                  <button className="secondary" onClick={reset}>
                    <RefreshCw size={16} />
                    重新校准
                  </button>
                  <button className="secondary" onClick={() => pause('paused')}>
                    <Pause size={15} />
                    暂停提示
                  </button>
                  <button className="secondary" onClick={() => pause('writing')}>
                    <PenLine size={16} />
                    正在书写，暂停提示
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>固定设备，正对镜头，让脸和双肩入框。坐到自己觉得舒适的位置，再设为参考。</p>
                <div className={styles.actions}>
                  <button disabled={view?.phase !== 'ready'} onClick={calibrate}>
                    设为参考
                  </button>
                  <button className="secondary" onClick={() => pause('paused')}>
                    暂停提示
                  </button>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            {mode === 'intro' ? (
              <>
                <p>
                  前置相机只在本机比较头部和双肩的位置。持续变化 {changeSeconds}{' '}
                  秒会弹出提醒。持续偏离时每分钟提醒一次，回正后自动收起，不影响学习计时。
                </p>
                <p className={styles.privacy}>
                  <ShieldCheck size={18} />
                  不录音，不保存或上传画面。参考仅本页有效，暂停或离开时关闭相机。
                </p>
              </>
            ) : (
              <>
                {mode === 'unavailable' && (
                  <p>请检查 HTTPS 或 localhost 连接、设备占用和模型加载情况。</p>
                )}
                <p>
                  摄像头已关闭。学习计时和定时提醒仍可用。{paused && '恢复提示会重新开启摄像头。'}
                </p>
              </>
            )}
            <div className={styles.actions}>
              <button onClick={start}>
                <Camera size={18} />
                {paused ? '恢复提示' : mode === 'intro' ? '开启摄像头' : '重试开启摄像头'}
              </button>
              <button className="secondary" onClick={close}>
                仅用时间提醒
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
