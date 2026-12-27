import { useRef, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { MessageCircleMore } from 'lucide-react'
import { useAssistant, type ChatScene } from '../features/ai/Assistant'
import { useApp } from '../app/state'
import mark from './mark.svg'
import css from './ChatTrigger.module.css'

function pageScene(path: string): ChatScene {
  const section = path.split('/')[1]
  if (section === 'study' || section === 'move') return section
  if (['rest', 'nap', 'sleep', 'wind-down', 'break'].includes(section ?? '')) return 'rest'
  return 'today'
}

export function ChatTrigger({
  children,
  scene,
  brand = false,
}: {
  children: ReactNode
  scene?: ChatScene
  brand?: boolean
}) {
  const { open } = useAssistant()
  const { pathname } = useLocation()
  const start = useRef<{ x: number; y: number } | null>(null)
  const drag = useRef(false)
  return (
    <button
      type="button"
      aria-label="和杉团聊天"
      aria-haspopup="dialog"
      title="点击和我聊聊"
      className={css.chat}
      data-brand={brand || undefined}
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY }
        drag.current = false
      }}
      onPointerMove={(e) => {
        if (
          start.current &&
          Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10
        )
          drag.current = true
      }}
      onPointerUp={() => {
        start.current = null
      }}
      onPointerCancel={() => {
        start.current = null
        drag.current = true
      }}
      onClick={(e) => {
        if (e.detail && drag.current) return
        e.currentTarget.focus({ preventScroll: true })
        open({ mode: 'chat', scene: scene ?? pageScene(pathname) })
      }}
    >
      {children}
      <span className={css.bubble} aria-hidden="true">
        <MessageCircleMore />
      </span>
    </button>
  )
}

export function BrandMark() {
  const { state } = useApp()
  const image = <img src={mark} width="36" alt="" />
  return state.preferences.showAvatar ? <ChatTrigger brand>{image}</ChatTrigger> : image
}
