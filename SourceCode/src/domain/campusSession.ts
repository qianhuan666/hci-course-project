import { z } from 'zod'
import { elapsedMs } from './time'

export const modules = {
  stretch: ['杉境舒展', '肩颈与上背跟练', '/study/stretch'],
  breathe: ['雪境呼吸', '放慢节奏，安静一会儿', '/rest/breathe?scene=snow'],
  wake: ['校园唤醒', '久坐后的限时活动', '/study/wake'],
  walk: ['体感漫步', '原地踏步，游览校园', '/move/walk-scene'],
} as const
export type Module = keyof typeof modules
export const places = ['二道门', '水杉林', '紫霞湖', '时间广场', '图书馆']
export const paths = [
  { id: 'lake', name: '紫霞湖畔', index: 3, length: 286, stop: '三迎桥' },
  { id: 'gate', name: '从二号门进校', index: 0, length: 503, stop: '二号路' },
  { id: 'bridge', name: '沿二号路过桥', index: 1, length: 286, stop: '二道门' },
  { id: 'books', name: '去图书馆', index: 2, length: 371, stop: '银杏广场' },
  { id: 'south', name: '南门广场', index: 4, length: 436, stop: '兵器博物馆' },
]
const integer = z.number().int().nonnegative()
const segment = z.object({
  move: integer.max(19).optional(),
  name: z.string().min(1).max(40),
  sec: integer.positive().max(3600),
  spot: integer.max(4),
  ms: integer,
  source: z.enum(['timer', 'pose', 'sensor']),
  count: integer.nullable(),
  result: z.enum(['pending', 'done', 'skipped', 'partial']),
  target: integer.optional(),
})
export const campusSession = z.object({
  version: z.literal(1),
  sessionId: z.string().min(1),
  module: z.enum(['stretch', 'breathe', 'wake', 'walk']),
  courseId: z.string(),
  title: z.string().max(60),
  segments: z.array(segment).min(1).max(300),
  route: z.string().optional(),
  progress: z.number().min(0).max(1).optional(),
  before: z.string().optional(),
  after: z.string().optional(),
  seated: z.boolean(),
  cycle: integer.optional(),
  destination: z.boolean().optional(),
  excluded: z.array(integer.max(19)).optional(),
  sources: z.array(z.enum(['pose', 'sensor', 'timer'])).optional(),
})
export type CampusData = z.infer<typeof campusSession>
export type Part = CampusData['segments'][number]
export type Run = {
  data: CampusData
  spans: { start: number; end: number }[]
  index: number
  status: 'playing' | 'paused' | 'review'
  since: number | null
  studyId?: string
  tour?: boolean
  tracking?: boolean
  sinceStep?: number
  marker?: boolean
}
export function part(name: string, sec: number, spot: number): Part {
  return { name, sec, spot, ms: 0, source: 'timer', count: null, result: 'pending' }
}
export function createRun(data: CampusData, now: number, studyId?: string, tour = false): Run {
  return { data, spans: [], index: 0, status: 'playing', since: now, studyId, tour }
}
export const totalMs = (r: Run) => elapsedMs(r.spans, 0)
export const duration = (r: Run) => r.data.segments.reduce((n, p) => n + p.sec, 0)
// In quick camera practice the 20 seconds are an estimate, not the completion criterion.
export const segmentLimitMs = (p: Part) => (p.target ? 3600 : p.sec) * 1000
export function tick(run: Run, now: number): Run {
  if (run.since === null || run.status !== 'playing' || now <= run.since) return run
  const r = structuredClone(run)
  let at = run.since
  while (at < now && r.status === 'playing') {
    const p = r.data.segments[r.index]!
    const dt = Math.min(now - at, segmentLimitMs(p) - p.ms)
    const last = r.spans.at(-1)
    if (last && last.end === at) last.end += dt
    else r.spans.push({ start: at, end: at + dt })
    at += dt
    p.ms += dt
    if (p.target && p.ms >= segmentLimitMs(p)) {
      p.result = 'partial'
      r.status = 'review'
    } else if (!p.target && p.ms >= p.sec * 1000) {
      p.result =
        p.source === 'pose' && p.count === 0 && r.data.module === 'stretch' ? 'partial' : 'done'
      if (r.index === r.data.segments.length - 1) r.status = 'review'
      else {
        r.index++
        if (r.data.segments[r.index]!.target) {
          r.since = null
          return r
        }
      }
    }
  }
  r.since = r.status === 'playing' ? now : null
  return r
}
export function recordReps(run: Run, at: number, increment: number): Run {
  if (
    run.status !== 'playing' ||
    !run.tracking ||
    !Number.isSafeInteger(increment) ||
    increment < 0
  )
    return run
  const old = run.data.segments[run.index]!
  if (old.count !== null && !increment && run.since !== null) return run
  const r = structuredClone(run)
  const p = r.data.segments[r.index]!
  p.source = 'pose'
  p.count = (p.count ?? 0) + increment
  r.since ??= at
  if (!p.target || p.count < p.target) return r
  const next = tick(r, at)
  if (next.status === 'review') return next
  next.data.segments[next.index]!.result = 'done'
  if (next.index + 1 === next.data.segments.length) next.status = 'review'
  else next.index++
  next.since = next.status === 'playing' && !next.data.segments[next.index]!.target ? at : null
  return next
}

export function followDemo(run: Run, at: number) {
  const next = structuredClone(tick(run, at))
  next.tracking = false
  next.since = next.status === 'playing' ? at : null
  for (const part of next.data.segments.slice(next.index)) {
    if (!part.target || part.result !== 'pending') continue
    delete part.target
    part.sec = Math.max(part.sec, Math.floor(part.ms / 1000) + 1)
    if (!part.count) {
      part.count = null
      part.source = 'timer'
    }
  }
  return next
}
export function change(run: Run, now: number, action: 'pause' | 'resume' | 'finish' | 'skip'): Run {
  if (run.status === 'review') return run
  const r = structuredClone(tick(run, now))
  if (r.status === 'review') return r
  const p = r.data.segments[r.index]!
  if (action === 'skip') {
    p.result = 'skipped'
    if (r.index + 1 < r.data.segments.length) r.index++
    else action = 'finish'
  }
  if (action === 'finish') {
    if (p.result === 'pending' && p.ms) p.result = 'partial'
    r.status = 'review'
  }
  if (action === 'resume') r.status = 'playing'
  if (action === 'pause') r.status = 'paused'
  r.since = r.status === 'playing' && !r.data.segments[r.index]!.target ? now : null
  return r
}
export function confirmedRun(run: Run, now: number) {
  const { segments, module, cycle } = run.data
  let last = 0
  for (const s of run.spans) {
    if (
      !Number.isSafeInteger(s.start) ||
      !Number.isSafeInteger(s.end) ||
      s.start < last ||
      s.end <= s.start ||
      s.end > now
    )
      return false
    last = s.end
  }
  const ms = totalMs(run)
  return (
    !run.tour &&
    run.status === 'review' &&
    ms >= 1000 &&
    ms <= 86400000 &&
    segments.reduce((n, p) => n + p.ms, 0) === ms &&
    segments.every(
      (p) => p.ms <= segmentLimitMs(p) && (p.source !== 'timer' || p.count === null),
    ) &&
    (module !== 'breathe' ||
      !cycle ||
      segments.every((p) => [5, 7, 9].includes(p.sec) && (!p.ms || p.ms === p.sec * 1000)))
  )
}

export function acceptSteps(r: Run, at: number, increment: number) {
  if (
    r.data.module !== 'walk' ||
    r.status !== 'playing' ||
    !r.tracking ||
    increment < 1 ||
    at <= (r.sinceStep ?? 0)
  )
    return r
  const last = r.spans.at(-1)?.end ?? at - 500
  const start = Math.max(last, r.sinceStep ?? at - 500, at - 1200)
  if (at <= start) return r
  const next = tick({ ...r, since: start }, at)
  const p = next.data.segments[0]!
  p.count = (p.count ?? 0) + increment
  const path = paths.find((a) => a.id === next.data.route) ?? paths[0]!
  next.data.progress = Math.min(1, (next.data.progress ?? 0) + increment / path.length)
  next.sinceStep = at
  next.since = null
  if (next.data.destination && next.data.progress === 1) {
    next.status = 'review'
    p.result = 'done'
  }
  return next
}
