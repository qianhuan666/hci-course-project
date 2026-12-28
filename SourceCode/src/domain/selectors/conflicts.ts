import type { Activity, Snapshot } from '../model'

type Interval = { start: number; end: number; id: string }
export type TimeConflict = Interval &
  (
    | { kind: 'study'; title: string }
    | { kind: 'reading' | 'sleep' }
    | { kind: 'activity'; activity: Activity }
  )

// Intervals are half-open. Backfilled walks only have a known absence window.
// Study timers are checked separately because reading during study is valid.
export function timeConflict(
  s: Snapshot,
  start: number,
  end: number,
  now: number,
  exclude?: string,
): TimeConflict | undefined {
  if (!(start < end && end <= now)) return
  const overlaps = (from: number, to: number) => from < to && from < end && start < to
  const night = s.sleep.find((r) => r.id !== exclude && overlaps(r.asleepAt, r.awakeAt))
  if (night) return { kind: 'sleep', id: night.id, start: night.asleepAt, end: night.awakeAt }
  const reading = s.readings.find((r) => r.id !== exclude && overlaps(r.start, r.end))
  if (reading) return { kind: 'reading', id: reading.id, start: reading.start, end: reading.end }
  for (const activity of s.activities) {
    if (activity.id === exclude) continue
    const window =
      activity.startedAt === null && activity.breakId
        ? s.breaks.find((b) => b.id === activity.breakId)
        : undefined
    const from = activity.startedAt ?? window?.windowStart
    const to = activity.endedAt ?? window?.windowEnd ?? now
    if (from !== undefined && overlaps(from, to))
      return { kind: 'activity', activity, id: activity.id, start: from, end: to }
  }
}

// Reading can overlap a study timer. Sleep cannot overlap its running spans.
export function sleepConflict(
  s: Snapshot,
  start: number,
  end: number,
  now: number,
  exclude?: string,
): TimeConflict | undefined {
  const conflict = timeConflict(s, start, end, now, exclude)
  if (conflict || !(start < end && end <= now)) return conflict
  for (const study of s.studies) {
    for (const span of study.runningSpans) {
      const until = span.end ?? now
      if (span.start < until && span.start < end && until > start)
        return { kind: 'study', id: study.id, title: study.title, start: span.start, end: until }
    }
  }
}

// All activities sharing a study break draw from the same time budget.
export function activityLimit(
  s: Snapshot,
  a: Activity,
  now = a.runningSpans.at(-1)?.end ?? a.endedAt ?? a.updatedAt,
) {
  const b = a.breakId && s.breaks.find((row) => row.id === a.breakId)
  if (!b) return 86400
  let end = now
  let used = 0
  for (const v of s.activities) {
    if (v.breakId !== b.id) continue
    end = Math.max(end, v.endedAt ?? v.runningSpans.at(-1)?.end ?? b.windowStart)
    if (v.id !== a.id && v.status === 'confirmed') used += v.actualSec ?? 0
  }
  end = b.windowEnd ?? end
  return Math.max(0, Math.min(86400, Math.floor((end - b.windowStart) / 1000) - used))
}

export function conflictMessage(conflict: TimeConflict) {
  if (conflict.kind === 'study')
    return '与学习任务「' + conflict.title + '」的计时重叠，请核对睡眠时间。'
  if (conflict.kind === 'sleep') return '与已有作息重叠，请核对睡眠时间。'
  if (conflict.kind === 'reading') return '与已有纸质阅读重叠，请核对时段。'
  return '这段时间已有活动记录，请调整时间或查看原记录。'
}

export function isManualMovement(
  a: Activity,
): a is Activity & { startedAt: number; endedAt: number } {
  return (
    ['walk', 'ball', 'run', 'other'].includes(a.kind) &&
    a.source === 'manual' &&
    !a.breakId &&
    !a.runningSpans.length &&
    a.startedAt !== null &&
    a.endedAt !== null
  )
}
export function isManualWalk(
  a: Activity,
): a is Activity & { kind: 'walk'; startedAt: number; endedAt: number } {
  return a.kind === 'walk' && isManualMovement(a)
}
