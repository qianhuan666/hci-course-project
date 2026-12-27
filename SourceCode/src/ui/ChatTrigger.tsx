import { useRef, type ReactNode, type PointerEvent } from 'react'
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
  onMove,
}: {
  children: ReactNode
  scene?: ChatScene
  brand?: boolean
  onMove?: (dx: number, dy: number, phase: 'drag' | 'drop' | 'cancel') => void
}) {
  const { open } = useAssistant()
  const { pathname } = useLocation()
  const start = useRef<{ id: number; x: number; y: number } | null>(null)
  const drag = useRef(false)
  function track(e: PointerEvent<HTMLButtonElement>, phase: 'drag' | 'drop' | 'cancel') {
    const origin = start.current
    if (!origin || origin.id !== e.pointerId) return
    const dx = e.clientX - origin.x,
      dy = e.clientY - origin.y
    if (phase === 'cancel' || Math.hypot(dx, dy) > (onMove ? 7 : 10)) drag.current = true
    if (phase !== 'drag') start.current = null
    if (drag.current) onMove?.(dx, dy, phase)
  }
  return (
    <button
      type="button"
      aria-label={onMove ? '和杉团聊天（可拖动）' : '和杉团聊天'}
      aria-haspopup="dialog"
      title={onMove ? '点击聊天，拖动或按方向键移动' : '点击和我聊聊'}
      data-floating={onMove ? true : undefined}
      className={css.chat}
      data-brand={brand || undefined}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        start.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
        drag.current = false
        if (onMove) e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => track(e, 'drag')}
      onPointerUp={(e) => track(e, 'drop')}
      onPointerCancel={(e) => track(e, 'cancel')}
      onLostPointerCapture={(e) => track(e, 'cancel')}
      onKeyDown={(e) => {
        if (!onMove) return
        const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (!dx && !dy) return
        e.preventDefault()
        onMove(dx * 24, dy * 24, 'drop')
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
