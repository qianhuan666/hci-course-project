import { useEffect, useRef } from 'react'
import { useApp } from '../../app/state'
export function Motion({
  step,
  fail,
}: {
  step: (count: number, ready: boolean, hint: string) => void
  fail: () => void
}) {
  const { services } = useApp()
  const cb = useRef({ step, fail })
  useEffect(() => {
    cb.current = { step, fail }
  })
  useEffect(() => {
    const source = services.phoneMotion()
    let ended = false,
      previous = 0
    const timer = setTimeout(() => {
      if (!ended) cb.current.fail()
    }, 6500)
    queueMicrotask(() => {
      if (ended) return
      void source
        .start((n) => {
          if (ended) return
          clearTimeout(timer)
          if (n > previous) cb.current.step(n - previous, true, '手机计步中')
          previous = n
        }, 'steps')
        .then(
          (result) => {
            if (!ended && result !== 'started') cb.current.fail()
          },
          () => {
            if (!ended) cb.current.fail()
          },
        )
    })
    return () => {
      ended = true
      clearTimeout(timer)
      source.stop()
    }
  }, [services])
  return null
}
