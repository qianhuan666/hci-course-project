import { useRef, useState, type PointerEvent } from 'react'

// Store a fraction of the available travel so rotation and panel resizing keep the preview in bounds.
export function useMirrorDrag() {
  const [position, setPosition] = useState<{ x: number; y: number }>()
  const grip = useRef<{ id: number; x: number; y: number } | null>(null)
  const clamp = (n: number) => Math.min(1, Math.max(0, n))
  return {
    style: position && {
      left: position.x * 100 + '%',
      top: position.y * 100 + '%',
      translate: -position.x * 100 + '% ' + -position.y * 100 + '%',
    },
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest('button')) return
      const rect = e.currentTarget.getBoundingClientRect()
      grip.current = { id: e.pointerId, x: e.clientX - rect.x, y: e.clientY - rect.y }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      const node = e.currentTarget
      const start = grip.current
      if (!start || start.id !== e.pointerId || !node.hasPointerCapture(e.pointerId)) return
      const parent = node.parentElement!.getBoundingClientRect()
      setPosition({
        x: clamp((e.clientX - parent.x - start.x) / Math.max(1, parent.width - node.offsetWidth)),
        y: clamp((e.clientY - parent.y - start.y) / Math.max(1, parent.height - node.offsetHeight)),
      })
    },
    onLostPointerCapture() {
      grip.current = null
    },
  }
}
