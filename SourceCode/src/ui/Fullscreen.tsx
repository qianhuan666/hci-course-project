import { useEffect, useRef, useState } from 'react'
import { Capacitor, SystemBars } from '@capacitor/core'
import { Maximize, Minimize } from 'lucide-react'

const android = Capacitor.getPlatform() === 'android'

export function Fullscreen({ autoEnter = false }: { autoEnter?: boolean }) {
  const [active, setActive] = useState(!android && !!document.fullscreenElement)
  const [failed, setFailed] = useState(false)
  const owned = useRef(false)
  useEffect(() => {
    if (android) return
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
  // The WebView's document fullscreen state does not control the Android window.
  useEffect(() => {
    if (!android || !active) return
    let disposed = false
    const hide = () => {
      if (document.hidden) return
      void SystemBars.hide().catch(() => {
        if (disposed) return
        setActive(false)
        setFailed(true)
      })
    }
    const exit = (event: Event) => {
      event.preventDefault()
      setActive(false)
    }
    document.addEventListener('exitAppFullscreen', exit)
    document.addEventListener('visibilitychange', hide)
    screen.orientation?.addEventListener('change', hide)
    hide()
    return () => {
      disposed = true
      document.removeEventListener('exitAppFullscreen', exit)
      document.removeEventListener('visibilitychange', hide)
      screen.orientation?.removeEventListener('change', hide)
      void SystemBars.show().catch(() => {})
    }
  }, [active])
  // Camera countdown may finish without a browser user gesture. Keep manual fullscreen available.
  useEffect(() => {
    if (!autoEnter) return
    if (android) setActive(true)
    else if (
      document.fullscreenEnabled &&
      !document.fullscreenElement &&
      navigator.userActivation?.isActive
    ) {
      void document.documentElement
        .requestFullscreen()
        .then(() => {
          owned.current = true
        })
        .catch(() => {})
    }
  }, [autoEnter])
  if (!android && !document.fullscreenEnabled) return null
  async function toggle() {
    try {
      setFailed(false)
      if (android) setActive((value) => !value)
      else if (document.fullscreenElement) await document.exitFullscreen()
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
      {failed && (
        <span role="status">{android ? '暂时无法隐藏系统栏' : '浏览器暂不支持切换全屏'}</span>
      )}
      <button onClick={toggle} aria-label={label} title={label}>
        {active ? <Minimize /> : <Maximize />}
      </button>
    </>
  )
}
