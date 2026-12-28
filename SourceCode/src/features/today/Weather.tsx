import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleHelp, CloudSun, RefreshCw } from 'lucide-react'
import { useApp } from '../../app/state'
import { clothingAdvice, weatherDescription, weatherTime } from '../../domain/weather'
import type { WeatherSnapshot } from '../../domain/weather'
import styles from './Weather.module.css'

export function WeatherSummary({
  onWeather,
}: {
  onWeather: (value: WeatherSnapshot | undefined) => void
}) {
  const { services } = useApp()
  const [weather, setWeather] = useState<WeatherSnapshot>()
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [sourceOpen, setSourceOpen] = useState(false)
  const controller = useRef<AbortController | undefined>(undefined)
  const refresh = useCallback(async () => {
    if (controller.current && !controller.current.signal.aborted) return
    const request = new AbortController()
    controller.current = request
    const timeout = window.setTimeout(() => {
      request.abort()
      setLoading(false)
      setFailed(true)
      onWeather(undefined)
    }, 8000)
    setLoading(true)
    try {
      const current = await services.weather(request.signal)
      if (!request.signal.aborted) {
        setWeather(current)
        onWeather(current)
        setFailed(false)
      }
    } catch {
      if (!request.signal.aborted) {
        setFailed(true)
        onWeather(undefined)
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

  return (
    <div className={styles.summary} role="status" aria-live="polite">
      <CloudSun size={20} aria-hidden="true" />
      {weather ? (
        <span className={styles.details}>
          <span className={styles.reading}>
            <span className={styles.readingText}>
              <span className={styles.location}>南京南理工</span>
              <strong className={styles.condition}>{weatherDescription(weather.code)}</strong>
            </span>
            <strong className={styles.temperature}>
              {Math.round(weather.temperature)}°<span className={styles.unit}>C</span>
            </strong>
          </span>
          <span className={styles.meta}>
            体感 {Math.round(weather.apparentTemperature)}° ·{' '}
            <time title="更新时间">
              <span className={styles.stampLabel}>更新 </span>
              {weatherTime(weather.time)}
            </time>
          </span>
          <span className={styles.clothing}>
            <strong>穿衣建议</strong>
            <span>{clothingAdvice(weather)}</span>
          </span>
          {failed && <small>天气更新失败，当前显示上次获取的数据。</small>}
        </span>
      ) : (
        <span className={styles.details}>
          <strong className={styles.condition}>
            {loading ? '正在获取南京当前天气…' : '天气暂不可用'}
          </strong>
          {!loading && failed && <span className={styles.meta}>请稍后刷新天气。</span>}
        </span>
      )}
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.refresh}
          aria-label="刷新天气"
          title="刷新天气"
          disabled={loading}
          onClick={() => void refresh()}
        >
          <RefreshCw size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.sourceToggle}
          aria-label="天气来源说明"
          title="天气来源说明"
          aria-expanded={sourceOpen}
          onClick={() => setSourceOpen((open) => !open)}
        >
          <CircleHelp size={17} aria-hidden="true" />
        </button>
      </div>
      {sourceOpen && (
        <span className={styles.sourceNote} role="note">
          天气数据来自 Open-Meteo，使用固定校园位置；不读取设备定位。
        </span>
      )}
    </div>
  )
}
