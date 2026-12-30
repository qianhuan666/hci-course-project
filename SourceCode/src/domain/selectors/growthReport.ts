import type { Activity, Snapshot } from '../model'
import { dayKey } from '../time'
import { midnight, DAY } from '../timetable'

export type PeriodDays = 7 | 30
type Metric = 'sleep' | 'walk' | 'breaks'
export type ReportRow = { id: string; at: number; value: number; links: string[]; detail?: string }
export type ReportMetric = { value: number | null; days: number; rows: ReportRow[] }
type RecoveryRow = { activity: Activity; at: number; before?: string; after?: string }
type Recovery = {
  kind: Activity['kind']
  rows: RecoveryRow[]
  days: number
  answered: number
  better: number
}

function metric(rows: ReportRow[], average = false): ReportMetric {
  rows.sort((a, b) => b.at - a.at)
  const days = new Set(rows.map((r) => dayKey(r.at))).size
  const total = rows.reduce((n, r) => n + r.value, 0)
  return { rows, days, value: days ? (average ? Math.round(total / days / 60000) : total) : null }
}

function period(s: Snapshot, start: number, end: number) {
  const within = (t: number) => t >= start && t <= end
  const sleep = metric(
    s.sleep
      .filter((r) => within(r.awakeAt))
      .map((r) => ({
        id: r.id,
        at: r.awakeAt,
        value: r.awakeAt - r.asleepAt,
        links: [r.id],
      })),
    true,
  )
  const linked = new Map<string, string[]>()
  const before = new Map<string, string>()
  const after = new Map<string, string>()
  for (const c of s.checkIns) {
    if (c.activityId && c.answer && c.phase !== 'daily') {
      const map = c.phase === 'before' ? before : after
      if (!map.has(c.activityId)) map.set(c.activityId, c.answer)
    }
  }
  const groups = new Map<Activity['kind'], RecoveryRow[]>()
  const walks: ReportRow[] = []
  for (const a of s.activities) {
    if (a.status !== 'confirmed') continue
    if (a.breakId) {
      const ids = linked.get(a.breakId) ?? []
      ids.push(a.id)
      linked.set(a.breakId, ids)
    }
    const at = a.endedAt ?? a.createdAt
    if (!within(at)) continue
    const list = groups.get(a.kind) ?? []
    list.push({ activity: a, at, before: before.get(a.id), after: after.get(a.id) })
    groups.set(a.kind, list)
    if (a.kind === 'walk')
      walks.push({
        id: a.id,
        at,
        links: [a.id],
        value: 1,
        detail: a.source === 'manual' ? '本人补记' : '计时确认',
      })
  }
  const walk = metric(walks)
  const breaks = metric(
    s.breaks.flatMap((b) =>
      b.confirmedAt !== null && within(b.confirmedAt)
        ? [
            {
              id: b.id,
              at: b.confirmedAt,
              value: 1,
              links: linked.get(b.id) ?? [],
              detail: b.mode === 'pause' ? '暂停后确认' : '返回后补记',
            },
          ]
        : [],
    ),
  )
  const recovery: Recovery[] = Array.from(groups, ([kind, rows]) => ({
    kind,
    rows: rows.sort((a, b) => b.at - a.at),
    days: new Set(rows.map((r) => dayKey(r.at))).size,
    answered: rows.filter((r) => r.after).length,
    better: rows.filter((r) => r.after === '舒服些了' || r.after === '精神多了').length,
  })).sort((a, b) => b.answered - a.answered || b.rows.length - a.rows.length)
  return { start: dayKey(start), end: dayKey(end), sleep, walk, breaks, recovery }
}

export function growthReport(s: Snapshot, now: number, days: PeriodDays) {
  const start = midnight(dayKey(now)) - (days - 1) * DAY
  const current = period(s, start, now)
  const previous = period(s, start - days * DAY, start - 1)
  function change(key: Metric) {
    const a = current[key],
      b = previous[key]
    if (a.days < 3 || b.days < 3 || a.value === null || b.value === null) return null
    return a.value - b.value
  }
  return { current, previous, change }
}
