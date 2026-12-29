import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from './state'
import type { WeatherSnapshot } from '../domain/weather'
export function useWeather(onWeather?: (value: WeatherSnapshot | undefined) => void) {
  const { services } = useApp()
  const [weather, setWeather] = useState<WeatherSnapshot>()
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const controller = useRef<AbortController | undefined>(undefined)
  const refresh = useCallback(async () => {
    if (controller.current && !controller.current.signal.aborted) return
    const request = new AbortController()
    controller.current = request
    const timeout = window.setTimeout(() => {
      request.abort()
      setLoading(false)
      setFailed(true)
      onWeather?.(undefined)
    }, 8000)
    setLoading(true)
    try {
      const current = await services.weather(request.signal)
      if (!request.signal.aborted) {
        setWeather(current)
        onWeather?.(current)
        setFailed(false)
      }
    } catch {
      if (!request.signal.aborted) {
        setFailed(true)
        onWeather?.(undefined)
      }
    } finally {
      window.clearTimeout(timeout)
      if (controller.current === request) controller.current = undefined
      if (!request.signal.aborted) setLoading(false)
    }
  }, [services, onWeather])

  useEffect(() => {
    void refresh()
    const interval = window.setInterval(
      () => {
        if (!document.hidden) void refresh()
      },
      15 * 60 * 1000,
    )
    const onVisibility = () => {
      if (!document.hidden) void refresh()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
      controller.current?.abort()
    }
  }, [refresh])

  return { weather, loading, failed, refresh }
}
