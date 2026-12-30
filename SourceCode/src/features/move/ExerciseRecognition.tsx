import { Cadence } from '../../domain/coach'
import { usePauseCameraForChat } from '../ai/Assistant'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../../app/state'
import type { Activity } from '../../domain/model'
import { regions } from '../../domain/framing'
import type { CameraFailure, ExercisePosePort, PhoneMotionPort } from '../../ports'
import type { VideoExercise } from '../../domain/exerciseRecognition'
import type { Landmark } from '../../domain/posture'
import type { ExercisePose } from '../../domain/exerciseRecognition'
import styles from './ExerciseRecognition.module.css'

export type RecognitionMode = 'steps' | VideoExercise

export function recognitionMode(activity: Activity): RecognitionMode | undefined {
  if (activity.kind === 'walk' || activity.kind === 'run') return 'steps'
  return activity.exercise
}

type Frame = { points: readonly Landmark[]; pose: ExercisePose; width: number; height: number }
const bones = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
] as const
const joints = [...new Set(bones.flat())]
export function Skeleton({
  frame,
  mode,
  required,
}: {
  frame: Frame
  mode?: VideoExercise
  required?: readonly number[]
}) {
  const { points, width, height } = frame
  const valid = (p: Landmark | undefined) =>
    p && (p.visibility ?? 0) >= 0.55 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
  return (
    <svg viewBox={'0 0 ' + width + ' ' + height} className={styles.skeleton} aria-hidden="true">
      {bones.map(
        ([a, b]) =>
          valid(points[a]) &&
          valid(points[b]) && (
            <line
              key={a + '-' + b}
              x1={points[a]!.x * width}
              y1={points[a]!.y * height}
              x2={points[b]!.x * width}
              y2={points[b]!.y * height}
            />
          ),
      )}
      {joints.map(
        (i) =>
          valid(points[i]) && (
            <circle
              key={i}
              data-focus-joint={(required ?? regions[mode!]).some((j) => j === i)}
              cx={points[i]!.x * width}
              cy={points[i]!.y * height}
              r={width * 0.009}
            />
          ),
      )}
    </svg>
  )
}

export function useRecognition(activity: Activity, active: boolean) {
  const mode = recognitionMode(activity)
  const { moveDraft, services } = useApp()
  const [count, setCount] = useState(() =>
    moveDraft.current?.id === activity.id ? moveDraft.current.count : undefined,
  )
  function onCount(value: number) {
    moveDraft.current = {
      id: activity.id,
      source: mode === 'steps' ? 'sensor' : 'pose',
      count: value,
    }
    setCount(value)
  }
  const [cadence] = useState(() => new Cadence())
  const [frame, setFrame] = useState<Frame>()
  const [status, setStatus] = useState<'idle' | 'starting' | 'running' | 'error'>('idle')
  const [message, setMessage] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const motion = useRef<PhoneMotionPort | null>(null)
  const pose = useRef<{ counter: ExercisePosePort; controller: AbortController } | null>(null)

  const stop = useCallback(
    (update = true) => {
      cadence.interrupt()
      const currentMotion = motion.current
      motion.current = null
      currentMotion?.stop()
      const currentPose = pose.current
      pose.current = null
      currentPose?.controller.abort()
      currentPose?.counter.stop()
      if (update) {
        setFrame(undefined)
        setStatus('idle')
        setMessage('')
      }
    },
    [cadence],
  )

  usePauseCameraForChat(() => {
    if (!pose.current) return false
    stop()
    setMessage('识别已暂停，点击开启视频计数可继续。')
    return true
  })
  useEffect(() => {
    if (!active) stop()
    const hide = () => {
      if (document.hidden && mode !== 'steps') stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      stop(false)
    }
  }, [active, stop, mode])

  async function startSensor() {
    if (!active || status === 'starting' || status === 'running') return
    setStatus('starting')
    setMessage('')
    const current = services.phoneMotion()
    motion.current = current
    const offset = count ?? 0
    try {
      const result = await current.start((next) => {
        if (motion.current !== current) return
        onCount(offset + next)
        setMessage('正在计步 · 步数由手机运动信号估算')
      }, 'steps')
      if (motion.current !== current) {
        current.stop()
        return
      }
      if (result !== 'started') {
        motion.current = null
        current.stop()
        setStatus('error')
        setMessage(
          result === 'insecure'
            ? '手机传感器需要在 HTTPS 或本机安全连接中使用。'
            : result === 'unsupported'
              ? '当前浏览器不支持手机运动传感器。'
              : result === 'denied'
                ? '未获得手机传感器权限，请在浏览器设置中允许后重试。'
                : '传感器识别已取消。',
        )
        return
      }
      setStatus('running')
      setMessage('正在等待手机运动信号，未收到信号时只计时。')
    } catch {
      if (motion.current === current) {
        motion.current = null
        current.stop()
        setStatus('error')
        setMessage('手机传感器启动失败，请检查权限后重试。')
      }
    }
  }

  function startVideo() {
    if (
      !mode ||
      mode === 'steps' ||
      !active ||
      !video.current ||
      document.hidden ||
      status === 'starting' ||
      status === 'running'
    )
      return
    setStatus('starting')
    setMessage('正在开启摄像头并加载识别模型…')
    const controller = new AbortController()
    const element = video.current
    const counter = services.exerciseCounter(element, mode)
    pose.current = { counter, controller }
    const offset = count ?? 0
    const updateStatus = (next: 'ready' | CameraFailure) => {
      if (controller.signal.aborted) return
      if (next === 'ready') {
        setStatus('running')
        setMessage('')
      } else {
        pose.current = null
        setFrame(undefined)
        setStatus('error')
        setMessage(
          next === 'denied'
            ? '未获得摄像头权限，请在浏览器设置中允许后重试。'
            : next === 'model'
              ? '本地模型加载失败，可重试或仅计时。'
              : '摄像头不可用，请检查安全连接和设备占用。',
        )
      }
    }
    void counter
      .start(
        controller.signal,
        (next) => {
          if (!controller.signal.aborted) {
            if (next > 0) cadence.record(performance.now())
            onCount(offset + next)
          }
        },
        updateStatus,
        (points, pose) => {
          if (!controller.signal.aborted)
            setFrame({
              points,
              pose,
              width: element.videoWidth || 640,
              height: element.videoHeight || 480,
            })
        },
      )
      .catch(() => {
        if (!controller.signal.aborted) {
          pose.current = null
          counter.stop()
          setStatus('error')
          setMessage('动作识别启动失败，请检查摄像头权限后重试。')
        }
      })
  }

  const started = status === 'running' || status === 'starting'
  const hint = !frame?.pose.valid
    ? '请调整位置，让全身入镜'
    : frame.pose.phase === 'start'
      ? '站稳，准备开始'
      : mode === 'squat'
        ? frame.pose.phase === 'active'
          ? '已下蹲 · 站起完成一次'
          : '站立 · 准备下蹲'
        : frame.pose.phase === 'active'
          ? '已打开 · 并拢完成一次'
          : '准备开合跳'
  return {
    mode,
    cadence,
    count,
    video,
    frame,
    status,
    started,
    stop,
    message: status === 'running' && mode !== 'steps' ? frame?.pose.hint || hint : message,
    toggle: () => (started ? stop() : mode === 'steps' ? startSensor() : startVideo()),
  }
}
