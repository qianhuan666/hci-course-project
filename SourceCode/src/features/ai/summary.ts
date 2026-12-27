import type { Snapshot } from '../../domain/model'
import { dayKey, campusTime, timerText } from '../../domain/time'
import { dayMs, trendDays, goalsAt, weeklyMovement } from '../../domain/selectors/progress'
import { usageDay } from '../../domain/selectors/usage'
import { weeklyReport, type Scene } from '../../domain/selectors/growth'

export const scopes = {
  study: '学习统计',
  move: '运动统计',
  sleep: '睡眠统计',
  feelings: '疲劳与情绪自评',
  notes: '学习任务及便签',
  suggestions: '建议响应统计',
}
export type Scope = keyof typeof scopes
export const keys = Object.keys(scopes) as Scope[]
export type Period = {
  goal?: boolean
  end: number
  length: number
  metrics?: readonly ('move' | 'breaks' | 'sleep')[]
  scene?: Scene
  metric?: 'accepted' | 'completed' | 'responded' | 'other'
}
export function periodName(p: Period) {
  const end = dayKey(p.end)
  return p.length === 1 ? end : dayKey(p.end - (p.length - 1) * dayMs) + ' 至 ' + end
}
type Row = { label: string; value: string | null; days?: string }
export type LocalCard = { label: string; rows: Row[]; details: string[] }
export function localCards(s: Snapshot, p: Period, now: number): LocalCard[] {
  return (p.length === 1 ? [p.end] : [p.end, p.end - p.length * dayMs]).map((end) => {
    const range = { ...p, end }
    const card: LocalCard = { label: periodName(range), rows: [], details: [] }
    localSummary(s, range, now, card)
    return card
  })
}
export function localSummary(s: Snapshot, p: Period, now: number, card?: LocalCard) {
  const fields: Partial<Record<Scope, string>> = {}
  if (p.goal) {
    const goals = goalsAt(s, now)
    const goal = goals?.current
    const progress = weeklyMovement(s, now)
    const value = goal?.unit === 'minutes' ? Math.floor(progress.seconds / 60) : progress.count
    fields.move = goal
      ? '本周运动目标' +
        (goals?.paused ? '（已暂停）' : '') +
        ' · ' +
        value +
        '/' +
        goal.target +
        (goal.unit === 'minutes' ? ' 分钟' : ' 次')
      : '本周未设置运动目标'
    return fields
  }
  if (p.scene && p.metric) {
    const report = weeklyReport(s, p.end, p.scene)
    const label = {
      accepted: '接受建议',
      completed: '实际完成',
      responded: '留下感受',
      other: '其他选择',
    }[p.metric]
    fields.suggestions = label + ' ' + report[p.metric].length + ' 次（当前筛选范围）'
    return fields
  }
  const days = trendDays(s, p.end, p.length)
  const start = campusTime(days[0]!.date + 'T00:00')
  const end = Math.min(now, start + p.length * dayMs)
  const included = (t: number) => t >= start && t < start + p.length * dayMs && t <= now
  function aggregate(label: string, values: (number | null)[], isTime = true, average = false) {
    const valid = values.filter((v) => v !== null)

    const total = valid.reduce((a, b) => a + b, 0)
    const value = valid.length
      ? isTime
        ? timerText(average ? total / valid.length : total)
        : total + ' 次'
      : null
    const days = value && p.length > 1 ? valid.length + '/' + p.length + ' 天' : undefined
    card?.rows.push({ label: label.trim(), value, days })
    return label + (value ?? '未记录') + (days ? '（有记录 ' + days + '）' : '')
  }
  const tasks = s.studies.filter((t) =>
    t.runningSpans.some((r) => r.start < end && (r.end ?? now) > start),
  )
  if (!p.metrics || p.metrics.includes('breaks')) {
    const pending = days.reduce((n, d) => n + d.summary.unverified.length, 0)
    if (card && tasks.length) card.details.push('学习计时 ' + tasks.length + ' 次')
    if (card && pending) card.details.push('待核实 ' + pending + ' 段')
    const study = p.metrics
      ? ''
      : aggregate(
          '学习 ',
          days.map((d) => {
            const u = usageDay(s, d.date, now)
            return u.learning || u.items.some((i) => i.kind === 'study' || i.kind === 'reading')
              ? u.learning
              : null
          }),
        ) +
        ' · 计时 ' +
        tasks.length +
        ' 次 · '
    fields.study =
      study +
      aggregate(
        '确认间歇 ',
        days.map((d) => d.values.breaks),
        false,
      ) +
      (pending ? ' · 待核实 ' + pending + ' 段' : '')
  }
  if (!p.metrics || p.metrics.includes('move')) {
    const rows = days.flatMap((d) => d.summary.movement)
    const pending = rows.filter((a) => a.actualSec === null).length
    if (card && rows.length) card.details.push('运动 ' + rows.length + ' 次')
    if (card && pending) card.details.push('待补时长 ' + pending + ' 次')
    fields.move =
      aggregate(
        '运动 ',
        days.map((d) => d.values.move),
      ) +
      (rows.length ? ' · ' + rows.length + ' 次' : '') +
      (pending ? ' · 待补时长 ' + pending + ' 次' : '')
  }
  if (!p.metrics || p.metrics.includes('sleep'))
    fields.sleep = aggregate(
      p.length === 1 ? '睡眠 ' : '日均睡眠 ',
      days.map((d) => d.values.sleep),
      true,
      true,
    )
  if (!p.metrics && !card) {
    fields.feelings =
      s.checkIns
        .filter((c) => included(c.recordedAt))
        .slice(0, 8)
        .map((c) => [c.answer, ...c.tags].filter(Boolean).join('、'))
        .filter(Boolean)
        .join(' / ')
        .slice(0, 300) || '未填写'
    fields.notes =
      [
        ...tasks.map((t) => [t.title, t.note].filter(Boolean).join(' · ')),
        ...s.windDowns.filter((w) => included(w.closedAt) && !w.archived).map((w) => w.note),
      ]
        .filter(Boolean)
        .slice(0, 5)
        .join(' / ')
        .slice(0, 400) || '未填写'
  }
  return fields
}
export function reportData(s: Snapshot, p: Period, now: number) {
  const ends = p.length === 1 ? [p.end] : [p.end, p.end - p.length * dayMs]
  return ends.map((end) => {
    const range = { ...p, end }
    return { label: periodName(range), fields: localSummary(s, range, now) }
  })
}
export function formatReport(blocks: ReturnType<typeof reportData>, allowed: Scope[]) {
  return blocks
    .flatMap(({ label, fields }) => {
      const lines = allowed.filter((k) => fields[k]).map((k) => scopes[k] + ' · ' + fields[k])
      return lines.length ? [label + '\n' + lines.join('\n')] : []
    })
    .join('\n\n')
}
export function summarize(s: Snapshot, p: Period, now: number, allowed: Scope[]) {
  return formatReport(reportData(s, p, now), allowed)
}
