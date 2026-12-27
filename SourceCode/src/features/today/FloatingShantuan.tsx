import { useRef, useState, useLayoutEffect, type RefObject } from 'react'
import { useApp } from '../../app/state'
import { AvatarArt } from '../../ui/common'
import { Ask } from '../ai/Assistant'
import { ChatTrigger } from '../../ui/ChatTrigger'
import styles from './Today.module.css'

const clamp = (value: number) => Math.max(0, Math.min(1, value))
type Point = { x: number; y: number }
type Placement = Point & { docked?: boolean; tab?: boolean }

// The temporary dock never changes the user's saved position.
function avoidControls(area: HTMLElement, preferred: Point, size: number): Placement {
  const box = area.getBoundingClientRect()
  const controls = [
    ...document.querySelectorAll<HTMLElement>(
      'main :is(button,a,input,select,summary,textarea,label,[role="button"])',
    ),
  ]
    .filter(
      (el) => !area.contains(el) && !el.closest('dialog') && !el.closest('.' + styles.edgeEntry),
    )
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0 && r.bottom >= 0 && r.top <= innerHeight)
  const free = (x: number, y: number, w: number) =>
    !controls.some(
      (r) =>
        r.left < x + w + 3 &&
        r.right > x - 3 &&
        r.top < y + (w * 225) / 220 + 3 &&
        r.bottom > y - 3,
    )
  const left = box.left + preferred.x * box.width
  const top = box.top + preferred.y * box.height
  if (free(left, top, size)) return preferred
  const side = 52
  const right = box.right + size - side
  const bottom = box.bottom + ((size - side) * 225) / 220
  const edges = preferred.x >= 0.5 ? [right, box.left] : [box.left, right]
  const slots = [
    box.top,
    top,
    bottom,
    ...controls.flatMap((r) => [r.bottom + 4, r.top - 4 - (side * 225) / 220]),
  ]
    .filter((y) => y >= box.top && y <= bottom)
    .sort((a, b) => Math.abs(a - top) - Math.abs(b - top))
  for (const x of edges) {
    const y = slots.find((y) => free(x, y, side))
    if (y !== undefined)
      return {
        x: (x - box.left) / Math.max(1, box.width),
        y: (y - box.top) / Math.max(1, box.height),
        docked: true,
      }
  }
  // On very short screens use the reserved footer space instead of covering a control.
  return { ...preferred, tab: true }
}

export function FloatingShantuan({
  header,
  fold,
}: {
  header: RefObject<HTMLElement | null>
  fold: () => void
}) {
  const { state, send } = useApp()
  const bounds = useRef<HTMLDivElement>(null)
  const custom = state.preferences.homeAvatarPosition
  const [placement, place] = useState<Placement>(custom ?? { x: 1, y: 0 })
  const [preview, setPreview] = useState<Point>()
  const start = useRef<Point | undefined>(undefined)
  useLayoutEffect(() => {
    const bar = header.current,
      area = bounds.current
    if (!bar || !area) return
    const align = () => {
      if (start.current) return
      const title = bar.getBoundingClientRect(),
        track = area.getBoundingClientRect()
      const avatar = area
        .querySelector<HTMLElement>('[data-measure]')!
        .getBoundingClientRect().width
      const preferred = custom ?? {
        x: clamp(
          (title.right - (innerWidth > 900 ? 68 : 0) - avatar - track.left) /
            Math.max(track.width, 1),
        ),
        y: clamp((title.bottom + scrollY + 4 - track.top) / Math.max(track.height, 1)),
      }
      const next = avoidControls(area, preferred, avatar)
      place((old) =>
        old.x === next.x && old.y === next.y && old.docked === next.docked && old.tab === next.tab
          ? old
          : next,
      )
    }
    let frame = 0
    const schedule = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          align()
        })
    }
    align()
    const observer = new ResizeObserver(schedule)
    observer.observe(bar)
    observer.observe(area.parentElement!)
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule)
    }
  }, [custom, header])
  const { x, y } = preview ?? placement
  return (
    <>
      <div ref={bounds} className={styles.floatArea} data-default={!custom || undefined}>
        <span data-measure="" style={{ position: 'absolute', width: 'var(--size)' }} />
        <div
          className={styles.floating}
          data-docked={(!preview && placement.docked) || undefined}
          hidden={!preview && placement.tab}
          style={{ left: x * 100 + '%', top: y * 100 + '%' }}
        >
          <ChatTrigger
            scene="today"
            onFold={fold}
            onMove={(dx, dy, phase) => {
              if (phase === 'cancel') {
                start.current = undefined
                setPreview(undefined)
                return
              }
              const { width, height } = bounds.current!.getBoundingClientRect()
              const origin = start.current ?? placement
              const position = {
                x: clamp(origin.x + dx / Math.max(1, width)),
                y: clamp(origin.y + dy / Math.max(1, height)),
              }
              if (phase === 'drag') {
                start.current = origin
                setPreview(position)
              } else {
                start.current = undefined
                setPreview(undefined)
                send({ type: 'preferences', patch: { homeAvatarPosition: position } })
              }
            }}
          >
            <AvatarArt pose="idle" />
          </ChatTrigger>
        </div>
      </div>
      {placement.tab && !preview && (
        <div className={styles.edgeEntry}>
          <Ask mode="chat" label="问问杉团" />
        </div>
      )}
    </>
  )
}
