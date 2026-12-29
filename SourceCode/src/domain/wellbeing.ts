import { clock, midnight, DAY } from './timetable'
import { campusTime } from './time'
import { z } from 'zod'
import type { Snapshot, Place } from './model'
import { dayKey } from './time'
export const moods = ['开心', '平静', '期待', '疲惫', '紧张', '低落', '烦躁'] as const
export const diaryEntry = z.object({
  date: z.iso.date(),
  mood: z.enum(moods),
  note: z.string().max(500),
  source: z.string().max(40),
  visible: z.boolean(),
})
export type DiaryEntry = z.infer<typeof diaryEntry>
export const fitOptions = ['合适', '不合适', '说不准'] as const
export const fitSchema = z.object({ value: z.enum(fitOptions), personalize: z.boolean() })
export const actionLabels = {
  study: '学习',
  break: '离屏短休',
  walk: '步行',
  run: '跑步',
  nap: '午休',
}
export const actionSchema = z
  .object({
    kind: z.enum(['study', 'break', 'walk', 'run', 'nap']),
    title: z.string().trim().min(1).max(60),
    minutes: z.number().int().min(1).max(180),
  })
  .strict()
export type HealthAction = z.infer<typeof actionSchema>
export const stepsSchema = z.array(actionSchema).min(1).max(6)
export const planSchema = z
  .object({
    date: z.iso.date(),
    goal: z.string().trim().min(1).max(60),
    budget: z.number().int().min(1).max(360),
    times: z.array(clock).optional(),
    foregroundReminder: z.boolean().optional(),
    steps: stepsSchema,
    done: z.array(z.number().int().min(0).max(5)),
  })
  .refine(
    (p) =>
      (!p.times ||
        (p.times.length === p.steps.length &&
          p.steps.every((a, i) => {
            const start = campusTime(p.date + 'T' + p.times![i])
            const end = p.times![i + 1]
              ? campusTime(p.date + 'T' + p.times![i + 1])
              : midnight(p.date) + DAY
            return start + a.minutes * 60000 <= end
          }))) &&
      p.steps.reduce((n, a) => n + a.minutes, 0) <= p.budget &&
      p.done.every((i) => i < p.steps.length) &&
      new Set(p.done).size === p.done.length,
  )
export type HealthPlan = z.infer<typeof planSchema>
export function recentFit(s: Snapshot, place: Place | undefined, now: number) {
  const after = s.checkIns
    .filter(
      (r) =>
        r.phase === 'after' &&
        r.fit?.personalize &&
        r.fit.value !== '说不准' &&
        r.recordedAt <= now &&
        now - r.recordedAt < 7 * 86400000,
    )
    .sort((a, b) => b.recordedAt - a.recordedAt)
  for (const row of after) {
    const a = s.activities.find(
      (a) => a.id === row.activityId && a.status === 'confirmed' && a.place === place,
    )
    if (a && (a.kind === 'walk' || a.kind === 'break' || a.kind === 'other'))
      return { kind: a.kind, value: row.fit!.value }
  }
}
export function examActive(s: Snapshot, now: number) {
  return !!s.preferences.examUntil && dayKey(now) <= s.preferences.examUntil
}
export function moodWeek(s: Snapshot, start: number) {
  const dates = Array.from({ length: 7 }, (_, i) => dayKey(start + i * 86400000))
  const entries = (s.diary ?? []).filter((d) => dates.includes(d.date))
  const stress = s.stress.filter((v) => dates.includes(dayKey(v.createdAt)))
  const sources = [...entries.map((e) => e.source), ...stress.map((v) => v.reason)].filter(Boolean)
  const counts = (items: string[]) =>
    Array.from(new Set(items))
      .map((label) => ({ label, count: items.filter((v) => v === label).length }))
      .sort((a, b) => b.count - a.count)
  return { entries, moods: counts(entries.map((e) => e.mood)), sources: counts(sources), stress }
}
