import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../app/state'
import { Combination } from '../../domain/campusTracker'
import css from './Grove.module.css'

export function Camera({
  move,
  sequence,
  step,
  fail,
}: {
  move: number
  sequence: number
  step: (count: number, ready: boolean, hint: string) => void
  fail: (reason: import('../../ports').CameraFailure) => void
}) {
  const tracker = useRef<Combination | null>(null)
  useEffect(() => {
    tracker.current = new Combination(move)
  }, [move, sequence])
  const video = useRef<HTMLVideoElement>(null)
  const { services } = useApp()
  const [hide, toggle] = useState(false)
  const callback = useRef({ step, fail })
  useEffect(() => {
    callback.current = { step, fail }
  })
  useEffect(() => {
    const control = new AbortController()
    const camera = services.postureCamera(video.current!, 85)
    queueMicrotask(() => {
      if (control.signal.aborted) return
      void camera.start(
        control.signal,
        (points, at) => {
          if (control.signal.aborted) return
          const f = tracker.current!.update(points, at)
          callback.current.step(f.increment, f.ready, f.hint)
        },
        (reason) => {
          if (!control.signal.aborted) callback.current.fail(reason)
        },
      )
    })
    return () => {
      control.abort()
      camera.stop()
    }
  }, [services])
  return (
    <div className={css.cam}>
      <video muted playsInline autoPlay ref={video} style={{ display: hide ? 'none' : 'block' }} />
      <button onClick={() => toggle(!hide)}>相机使用中 · {hide ? '显示' : '隐藏'}</button>
    </div>
  )
}
