import { missingPart, regions } from '../../domain/framing'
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
export default function Mirror() {
  const { services } = useApp()
  const video = useRef<HTMLVideoElement>(null)
  const session = useRef<AbortController | null>(null)
  const [angle, adjust] = useState(25)
  const [pose, draw] = useState<Pose>()
  const [status, set] = useState('手动体验 · 相机关闭')
  const stop = useCallback((msg: string) => {
    session.current?.abort()
    session.current = null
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
        (points) => {
          if (controller.signal.aborted) return
          const next = mirrorPose(points, el.videoWidth / (el.videoHeight || 1))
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
  const frame = pose ?? sample(live ? 55 : angle)
  return (
    <div className={campus.page}>
      <CampusHeader title="杉团分身" now={useNow()} />
      <Link to="/move">返回运动</Link>
      <div className={css.layout}>
        <section className={css.scene} aria-label="数字健康分身">
          <div className={css.stage}>
            <div className={css.body}>
              <AvatarArt pose="move" />
            </div>
            <svg aria-label="杉团的手臂" viewBox="-64 0 348 250">
              <Limb arm={frame.left} />
              <Limb arm={frame.right} />
            </svg>
          </div>
          <video ref={video} playsInline muted hidden={!live} aria-label="实时相机预览" />
          <strong role="status">{status}</strong>
        </section>
        <section className={css.controls}>
          <h2>和杉团一起动一动</h2>
          <p>面向相机，抬起双手或弯曲手肘。杉团会跟随你的手臂动作。</p>
          <small>
            相机仅用于本机姿态识别，不录制、不上传，也不自动生成运动记录。离开页面、切到后台或打开聊天都会关闭相机。
          </small>
          {live ? (
            <button onClick={() => stop('手动体验 · 相机关闭')}>
              <CameraOff />
              关闭相机
            </button>
          ) : (
            <>
              <button onClick={start}>
                <Camera />
                开启相机跟随
              </button>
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
            </>
          )}
          <Ask mode="chat" scene="move" label="问问杉团" />
        </section>
      </div>
    </div>
  )
}
