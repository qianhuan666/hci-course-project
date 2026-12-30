import type { Activity, Snapshot } from '../model'
import { dayKey } from '../time'
import { midnight, DAY } from '../timetable'
import type { growthReport } from './growthReport'

export function coached(a: Activity) {
  return (
    a.status === 'confirmed' &&
    !!(
      a.campus ||
      a.exercise ||
      a.kind === 'reach' ||
      a.kind === 'stretch' ||
      a.countSource === 'pose'
    )
  )
}
export function practiceDays(activities: Activity[]) {
  return practiceDates(activities).size
}
export function practiceDates(activities: Activity[]) {
  return new Set(
    activities
      .filter((a) => coached(a) && a.actualSec)
      .map((a) => dayKey(a.endedAt ?? a.createdAt)),
  )
}
export function coachGrowth(
  s: Snapshot,
  current: ReturnType<typeof growthReport>['current'],
  now: number,
) {
  const rows = current.recovery
    .flatMap((g) => g.rows)
    .filter(({ activity: a }) => !['nap', 'break'].includes(a.kind))
    .sort((a, b) => b.at - a.at)
  const adjustments = s.studies
    .flatMap((study) =>
      (study.adjustments ?? [])
        .filter((at) => at <= now && dayKey(at) >= current.start && dayKey(at) <= current.end)
        .map((at) => ({ study, at })),
    )
    .sort((a, b) => b.at - a.at)
  const counted = rows.filter((r) => r.activity.actualSec)
  const breaks = new Set(counted.map((r) => r.activity.breakId).filter(Boolean)).size
  const shoulders = rows.filter((r) => r.activity.kind === 'stretch')
  const weekly = counted.filter((r) => r.at >= midnight(current.end) - 6 * DAY).length
  return {
    rows,
    adjustments,
    breaks,
    weekly,
    shoulders,
    days: practiceDays(rows.map((r) => r.activity)),
  }
}
