import { useRef, useState, useLayoutEffect, type RefObject } from 'react'
import { useApp } from '../../app/state'
import { AvatarArt } from '../../ui/common'
import { ChatTrigger } from '../../ui/ChatTrigger'
import styles from './Today.module.css'

const clamp = (value: number) => Math.max(0, Math.min(1, value))

export function FloatingShantuan({ header }: { header: RefObject<HTMLElement | null> }) {
  const { state, send } = useApp()
  const bounds = useRef<HTMLDivElement>(null)
  const [preview, setPreview] = useState<{ x: number; y: number }>()
  const [initial, setInitial] = useState({ x: 1, y: 0 })
  const custom = state.preferences.homeAvatarPosition
  // Anchor the default to the page header, even on wide screens with a centered layout.
  useLayoutEffect(() => {
    const bar = header.current
    const area = bounds.current
    if (custom || !bar || !area) return
    const align = () => {
      const title = bar.getBoundingClientRect()
      const track = area.getBoundingClientRect()
      const inset = window.innerWidth > 900 ? 68 : 0
      const size = area.firstElementChild!.getBoundingClientRect().width
      setInitial({
        x: clamp((title.right - inset - size - track.left) / Math.max(track.width, 1)),
        y: clamp((title.bottom + window.scrollY + 4 - track.top) / Math.max(track.height, 1)),
      })
    }
    align()
    window.addEventListener('resize', align)
    return () => window.removeEventListener('resize', align)
  }, [custom, header])
  const saved = custom ?? initial
  const { x, y } = preview ?? saved
  return (
    <div ref={bounds} className={styles.floatArea} data-default={!custom || undefined}>
      <div className={styles.floating} style={{ left: x * 100 + '%', top: y * 100 + '%' }}>
        <ChatTrigger
          scene="today"
          onMove={(dx, dy, phase) => {
            if (phase === 'cancel') {
              setPreview(undefined)
              return
            }
            // Relative coordinates keep the same placement across resize and rotation.
            const { width, height } = bounds.current!.getBoundingClientRect()
            const position = {
              x: width ? clamp(saved.x + dx / width) : saved.x,
              y: height ? clamp(saved.y + dy / height) : saved.y,
            }
            if (phase === 'drag') setPreview(position)
            else {
              setPreview(undefined)
              send({ type: 'preferences', patch: { homeAvatarPosition: position } })
            }
          }}
        >
          <AvatarArt pose="idle" />
        </ChatTrigger>
      </div>
    </div>
  )
}
