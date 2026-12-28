import { z } from 'zod'
import { campusTime, dayKey, timeOf } from './time'
import type { Snapshot } from './model'
import type { HealthPlan } from './wellbeing'
export const DAY = 86400000
export const midnight = (date: string) => campusTime(date + 'T00:00')
export const plusDays = (date: string, n: number) => dayKey(midnight(date) + DAY * n)
export function weekday(date: string) {
  return (new Date(date + 'T00:00Z').getUTCDay() + 6) % 7
}
export const monday = (date: string) => plusDays(date, -weekday(date))
export const weekNumber = (date: string, term: string) =>
  1 + Math.floor((midnight(date) - midnight(term)) / (7 * DAY))
export const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export const courseSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().trim().min(1).max(60),
    room: z.string().max(60),
    date: z.iso.date(),
    start: clock,
    end: clock,
    repeat: z.enum(['once', 'weekly', 'odd', 'even']),
    until: z.iso.date(),
    skip: z.array(z.iso.date()),
  })
  .refine(
    (c) =>
      c.end > c.start &&
      c.date <= '2099-12-31' &&
      c.date >= '2000-01-01' &&
      (c.repeat === 'once' || (c.until >= c.date && c.until <= plusDays(c.date, 366))),
  )
export type Course = z.infer<typeof courseSchema>
export const timetableSchema = z
  .object({
    term: z.iso.date().refine((v) => weekday(v) === 0 && v >= '2000-01-01' && v <= '2099-12-31'),
    travel: z.number().int().min(0).max(180),
    courses: z.array(courseSchema).max(500),
  })
  .refine((t) => new Set(t.courses.map((c) => c.id)).size === t.courses.length)
export type Timetable = z.infer<typeof timetableSchema>
export function emptyTable(date: string): Timetable {
  return { term: monday(date), travel: 10, courses: [] }
}
export function blankCourse(date: string): Course {
  return {
    date,
    title: '',
    room: '',
    id: '',
    start: '08:00',
    end: '09:40',
    repeat: 'once',
    until: plusDays(date, 17 * 7),
    skip: [],
  }
}
export function occurs(c: Course, date: string, term: string) {
  if (c.skip.includes(date)) return false
  if (c.repeat === 'once') return date === c.date
  if (date < c.date || date > c.until || weekday(c.date) !== weekday(date)) return false
  const week = weekNumber(date, term)
  return week > 0 && (c.repeat === 'weekly' || (c.repeat === 'odd') === (week % 2 === 1))
}
export function datesOf(c: Course, term: string) {
  const dates: string[] = []
  for (let i = 0; i <= 52; i++) {
    const d = plusDays(c.date, i * 7)
    if (c.repeat !== 'once' && d > c.until) break
    if (occurs(c, d, term)) dates.push(d)
    if (c.repeat === 'once') break
  }
  return dates
}
export function tableIssue(t: Timetable) {
  if (!timetableSchema.safeParse(t).success)
    return '请核对课程名称、日期和起止时间。重复范围最多一年，最多保存 500 门课。'
  const byDate = new Map<string, Course[]>()
  for (const c of t.courses) {
    const days = datesOf(c, t.term)
    if (!days.length && !c.skip.length) return '「' + c.title + '」在所选学期和周次没有上课日期。'
    for (const date of days) {
      const others = byDate.get(date) ?? []
      const conflict = others.find((o) => o.start < c.end && o.end > c.start)
      if (conflict) return date + '「' + c.title + '」与「' + conflict.title + '」上课时间重叠。'
      others.push(c)
      byDate.set(date, others)
    }
  }
}
export type Slot = { start: number; end: number }
export function lessons(table: Timetable, date: string) {
  return table.courses
    .filter((c) => occurs(c, date, table.term))
    .map((c) => ({
      course: c,
      start: campusTime(date + 'T' + c.start),
      end: campusTime(date + 'T' + c.end),
    }))
    .sort((a, b) => a.start - b.start)
}
export function available(table: Timetable, now: number, limit?: number) {
  const date = dayKey(now)
  const next = [...lessons(table, date), ...lessons(table, plusDays(date, 1))].find(
    (l) => l.end > now,
  )
  const leave = next ? next.start - table.travel * 60000 : undefined
  const inClass = !!next && now >= next.start
  const minutes =
    leave === undefined
      ? limit
      : Math.min(limit ?? Infinity, Math.max(0, Math.floor((leave - now) / 60000)))
  return { next, leave, inClass, minutes }
}
export function busySlots(table: Timetable, date: string): Slot[] {
  return [...lessons(table, date), ...lessons(table, plusDays(date, 1))].map((c) => ({
    start: c.start - table.travel * 60000,
    end: c.end,
  }))
}
export const overlaps = (a: Slot, b: Slot) => a.start < b.end && a.end > b.start
export function slots(plan: HealthPlan) {
  return plan.steps.map((a, i) => {
    const start = campusTime(plan.date + 'T' + plan.times![i])
    return { start, end: start + a.minutes * 60000 }
  })
}
export function arrange(
  plan: HealthPlan,
  table: Timetable,
  from: number,
  delay: number,
  mode: 'schedule' | 'shift',
) {
  const date = plan.date
  const old = plan.times ? slots(plan) : []
  const blocks = busySlots(table, date)
  const earliest = Math.ceil(from / 60000) * 60000
  let cursor = earliest
  const times: string[] = []
  for (const [i, step] of plan.steps.entries()) {
    const prior = old[i]
    const fixed =
      mode === 'shift' &&
      prior &&
      (plan.done.includes(i) || (step.kind === 'study' && prior.start <= from && prior.end > from))
    if (fixed) {
      times.push(timeOf(prior.start))
      cursor = Math.max(cursor, prior.end + (plan.done.includes(i) ? 0 : delay * 60000))
      continue
    }
    if (mode === 'shift' && prior)
      cursor = Math.max(cursor, prior.start + delay * 60000, earliest + delay * 60000)
    const span = step.minutes * 60000
    for (const block of blocks)
      if (overlaps({ start: cursor, end: cursor + span }, block)) cursor = block.end
    if (
      cursor < midnight(date) ||
      cursor + span > midnight(date) + DAY ||
      cursor + span > (old[i + 1] && plan.done.includes(i + 1) ? old[i + 1]!.start : Infinity)
    )
      return
    times.push(timeOf(cursor))
    cursor += span
  }
  return times
}
export function records(s: Snapshot, date: string, now: number) {
  const start = midnight(date),
    end = start + DAY
  const list: { title: string; start: number; end: number; running: boolean; link: string }[] = []
  function add(title: string, a: number, b: number | null, link: string) {
    if (a < end && (b ?? now) > start)
      list.push({
        title,
        start: Math.max(a, start),
        end: Math.min(b ?? now, end),
        running: b === null && dayKey(now) === date,
        link,
      })
  }
  for (const study of s.studies)
    for (const span of study.runningSpans)
      add('学习 · ' + study.title, span.start, span.end, '/study/usage?day=' + date)
  for (const r of s.readings) add('阅读 · 纸质阅读', r.start, r.end, '/study/usage?day=' + date)
  for (const r of s.sleep)
    add('夜间睡眠', r.asleepAt, r.awakeAt, '/sleep?id=' + encodeURIComponent(r.id))
  return list
}
