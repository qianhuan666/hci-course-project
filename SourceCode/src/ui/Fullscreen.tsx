import { useEffect, useRef, useState } from 'react'
import { Maximize, Minimize } from 'lucide-react'
export function Fullscreen() {
  const [active, setActive] = useState(!!document.fullscreenElement)
  const [failed, setFailed] = useState(false)
  const owned = useRef(false)
  useEffect(() => {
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
  if (!document.fullscreenEnabled) return null
  async function toggle() {
    try {
      setFailed(false)
      if (document.fullscreenElement) await document.exitFullscreen()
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
      {failed && <span role="status">浏览器暂不支持切换全屏</span>}
      <button onClick={toggle} aria-label={label} title={label}>
        {active ? <Minimize /> : <Maximize />}
      </button>
    </>
  )
}
