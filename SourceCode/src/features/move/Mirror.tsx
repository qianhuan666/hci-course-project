import { CoachCue } from '../../ui/CoachCue'
import { ReadyGate, missingPart, regions } from '../../domain/framing'
import { useRef, useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Camera, CameraOff } from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { usePauseCameraForChat, Ask } from '../ai/Assistant'
import { sample, mirrorPose, type Pose, type Arm } from '../../domain/mirror'
import { AvatarArt } from '../../ui/common'
import { CampusHeader } from '../../ui/Campus'
import campus from '../../ui/Campus.module.css'
import css from './Mirror.module.css'
function Limb({ arm }: { arm: Arm }) {
  const { shoulder: s, elbow: e, wrist: w } = arm
  const line = `M ${s.x} ${s.y} L ${0.8 * e.x + 0.2 * s.x} ${0.8 * e.y + 0.2 * s.y} Q ${e.x} ${e.y} ${0.8 * e.x + 0.2 * w.x} ${0.8 * e.y + 0.2 * w.y} L ${w.x} ${w.y}`
  return (
    <g fill="none" strokeLinecap="round">
      <path d={line} stroke="#294a3e" strokeWidth="30" />
      <path d={line} stroke="#fffdf2" strokeWidth="22" />
      <circle cx={w.x} cy={w.y} r="14" fill="#fffdf2" stroke="#294a3e" strokeWidth="4" />
    </g>
  )
}
type Mode = '镜像' | '示范' | '陪练'
const moves = [
  { angle: 55, name: '双手放下' },
  { angle: 0, name: '双臂展开' },
  { angle: -60, name: '抬起双手' },
  { angle: 0, name: '双臂展开' },
]
export function Buddy({ frame }: { frame: Pose }) {
  return (
    <div className={css.stage}>
      <div className={css.body}>
        <AvatarArt pose="move" />
      </div>
      <svg aria-label="杉团的手臂" viewBox="-64 0 348 250">
        <Limb arm={frame.left} />
        <Limb arm={frame.right} />
      </svg>
    </div>
  )
}
export default function Mirror() {
  const { services } = useApp()
  const video = useRef<HTMLVideoElement>(null)
  const session = useRef<AbortController | null>(null)
  const [mode, change] = useState<Mode>('镜像')
  const [step, advance] = useState(0)
  const [playing, play] = useState(false)
  const since = useRef<number | undefined>(undefined)
  const [angle, adjust] = useState(25)
  const [pose, draw] = useState<Pose>()
  const stepRef = useRef(0)
  function next() {
    since.current = undefined
    stepRef.current++
    advance(stepRef.current)
  }
  const target = moves[step % moves.length]!
  useEffect(() => {
    if (mode !== '示范' || !playing) return
    const t = window.setInterval(next, 2400)
    return () => window.clearInterval(t)
  }, [mode, playing])
  const [status, set] = useState('手动体验 · 相机关闭')
  const stop = useCallback((msg: string) => {
    session.current?.abort()
    session.current = null
    since.current = undefined
    draw(undefined)
    set(msg)
  }, [])
  usePauseCameraForChat(() => {
    if (!session.current) return false
    stop('对话中已关闭相机，需要时可重新开启。')
    return true
  })
  useEffect(() => {
    const hide = () => {
      if (session.current) stop('已转到后台，相机关闭。')
    }
    const check = () => {
      if (document.hidden) hide()
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pagehide', hide)
    return () => {
      session.current?.abort()
      session.current = null
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pagehide', hide)
    }
  }, [stop])
  function start() {
    const el = video.current
    if (!el || session.current || document.hidden) return
    const controller = new AbortController()
    session.current = controller
    const gate = new ReadyGate()
    set('正在打开相机并加载本机模型…')
    const fail = (reason: string) => {
      if (!controller.signal.aborted)
        stop(
          reason === 'denied'
            ? '相机权限未开启，可使用手动体验。'
            : reason === 'model'
              ? '本机模型加载失败，可使用手动体验。'
              : '相机或模型不可用，可使用手动体验。',
        )
    }
    void services
      .postureCamera(el, 66)
      .start(
        controller.signal,
        (points, at) => {
          if (controller.signal.aborted) return
          const next = mirrorPose(points, el.videoWidth / (el.videoHeight || 1))
          const issue = missingPart(points, regions.reach)
          const remaining = gate.update(!!next && !issue, at, points[11])
          if (remaining !== 0) {
            since.current = undefined
            draw(undefined)
            set(issue || (remaining ? '即将开始 · ' + remaining : '请让双肩、双肘和手腕入镜'))
            return
          }
          if (mode === '陪练') {
            const current = moves[stepRef.current % moves.length]!
            const match =
              next &&
              [11, 12].every((i) => {
                const d = points[i + 4]!.y - points[i]!.y
                return current.angle < 0
                  ? d < -0.08
                  : current.angle > 0
                    ? d > 0.09
                    : Math.abs(d) < 0.08 && Math.abs(points[i + 4]!.x - points[i]!.x) > 0.1
              })
            if (!match) since.current = undefined
            else since.current ??= at
            if (since.current !== undefined && at - since.current > 650) {
              since.current = undefined
              stepRef.current++
              advance(stepRef.current)
            }
            set(
              !next
                ? '请让双肩、双肘和手腕入镜'
                : match
                  ? '跟上了，保持片刻'
                  : '请跟着杉团做 · ' + current.name,
            )
            return
          }
          draw(next)
          set(
            next
              ? '正在跟随 · 镜像显示'
              : missingPart(points, regions.reach) || '请让双肩、手肘和手腕都出现在画面中。',
          )
        },
        fail,
      )
      .catch(() => fail('unavailable'))
  }
  const live = !!session.current
  const frame = mode === '镜像' ? (pose ?? sample(live ? 55 : angle)) : sample(target.angle)
  return (
    <div className={campus.page}>
      <CampusHeader title="杉团分身" now={useNow()} />
      <Link to="/move">返回运动</Link>
      <div className={css.layout}>
        <section className={css.scene} aria-label="数字健康分身">
          <Buddy frame={frame} />
          <video ref={video} playsInline muted hidden={!live} aria-label="实时相机预览" />
          {live && mode === '陪练' && (
            <CoachCue cue={status.startsWith('即将开始') ? status : target.name} count={step} />
          )}
          <strong role="status">{mode === '示范' ? target.name : status}</strong>
          {mode === '陪练' && <b>已跟上 {step} 个动作</b>}
        </section>
        <section className={css.controls}>
          <h2>和杉团一起动一动</h2>
          <div className={css.modes} role="group" aria-label="分身模式">
            {(['镜像', '示范', '陪练'] as const).map((value) => (
              <button
                key={value}
                aria-pressed={mode === value}
                onClick={() => {
                  stop(value === '示范' ? '跟随示范练习' : '相机关闭 · 准备好再开始')
                  change(value)
                  stepRef.current = 0
                  since.current = undefined
                  advance(0)
                  play(false)
                }}
              >
                {value}
              </button>
            ))}
          </div>
          {mode === '示范' ? (
            <p>无需相机。先放下双手，向两侧展开，再抬起、展开。</p>
          ) : mode === '陪练' ? (
            <p>双肩、双肘和手腕稳定入镜后自动倒数 3 秒。跟着杉团做，保持片刻后自动切换。</p>
          ) : (
            <p>双肩、双肘和手腕稳定入镜后自动倒数 3 秒，杉团会跟随你的手臂动作。</p>
          )}
          <small>
            相机仅用于本机姿态识别，不录制、不上传，也不自动生成运动记录。离开页面、切到后台或打开聊天都会关闭相机。
          </small>
          {mode === '示范' ? (
            <>
              <button onClick={() => play(!playing)}>{playing ? '暂停示范' : '播放示范'}</button>
              <button className="secondary" onClick={next}>
                下一个动作
              </button>
            </>
          ) : live ? (
            <button onClick={() => stop('手动体验 · 相机关闭')}>
              <CameraOff />
              关闭相机
            </button>
          ) : (
            <>
              <button onClick={start}>
                <Camera />
                {mode === '镜像' ? '开启相机跟随' : '开启相机陪练'}
              </button>
              {mode === '镜像' && (
                <label>
                  手动体验 · 拖动调整双臂
                  <input
                    type="range"
                    min="-85"
                    max="70"
                    value={angle}
                    onChange={(e) => adjust(Number(e.target.value))}
                  />
                </label>
              )}
            </>
          )}
          <Ask mode="chat" scene="move" label="问问杉团" />
        </section>
      </div>
    </div>
  )
}
