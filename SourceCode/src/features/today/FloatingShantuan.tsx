import { useRef, useState } from 'react'
import { useApp } from '../../app/state'
import { AvatarArt } from '../../ui/common'
import { ChatTrigger } from '../../ui/ChatTrigger'
import styles from './Today.module.css'

const clamp = (value: number) => Math.max(0, Math.min(1, value))

export function FloatingShantuan() {
  const { state, send } = useApp()
  const bounds = useRef<HTMLDivElement>(null)
  const [preview, setPreview] = useState<{ x: number; y: number }>()
  const saved = state.preferences.homeAvatarPosition ?? { x: 1, y: 1 }
  const { x, y } = preview ?? saved
  return (
    <div ref={bounds} className={styles.floatArea}>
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
