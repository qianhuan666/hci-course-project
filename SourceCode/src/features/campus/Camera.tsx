import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../app/state'
import { StudioTracker } from '../../domain/studio'
import css from './Grove.module.css'

export function Camera({
  step,
  fail,
}: {
  step: (count: number, ready: boolean, hint: string) => void
  fail: () => void
}) {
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
    const tracker = new StudioTracker('march')
    let n = 0
    void camera.start(
      control.signal,
      (points, at) => {
        if (control.signal.aborted) return
        const f = tracker.update(points, at)
        const next = f.count - n
        n = f.count
        callback.current.step(next, !f.lost && !f.countdown, f.hint)
      },
      () => {
        if (!control.signal.aborted) callback.current.fail()
      },
    )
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
