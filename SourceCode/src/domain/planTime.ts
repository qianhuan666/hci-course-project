import { z } from 'zod'
import { campusTime, dayKey } from './time'
import type { HealthPlan } from './wellbeing'
export const DAY = 86400000
export const midnight = (date: string) => campusTime(date + 'T00:00')
export const plusDays = (date: string, n: number) => dayKey(midnight(date) + DAY * n)
export function weekday(date: string) {
  return (new Date(date + 'T00:00Z').getUTCDay() + 6) % 7
}
export const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export type Slot = { start: number; end: number }
export function slots(plan: HealthPlan) {
  return plan.steps.map((a, i) => {
    const start = campusTime(plan.date + 'T' + plan.times![i])
    return { start, end: start + a.minutes * 60000 }
  })
}

export function amount(s: string): number {
  const digits = '零一二三四五六七八九'
  if (/^\d+$/.test(s)) return Number(s)
  if (s === '两') return 2
  if (s === '半') return 0.5
  const parts = s.split('十')
  if (parts.length === 1) return digits.indexOf(s)
  if (parts.length !== 2 || parts.some((p) => p.length > 1)) return NaN
  return (parts[0] ? digits.indexOf(parts[0]) : 1) * 10 + (parts[1] ? digits.indexOf(parts[1]) : 0)
}

// Durations attached to a specific task are not the user's total free time.
export function freeMinutes(text: string) {
  const match =
    /(?:只有|还有|有空|有|空出|可用时间(?:是|为)?|剩下|剩)([0-9一二三四五六七八九十两半]+)(?:个)?(小时|分钟)(?!前|后|的?课)/.exec(
      text.normalize('NFKC').replace(/\s+/g, ''),
    )
  if (!match) return
  const n = amount(match[1]!) * (match[2] === '小时' ? 60 : 1)
  return Number.isInteger(n) && n > 0 && n <= 1440 ? n : undefined
}
