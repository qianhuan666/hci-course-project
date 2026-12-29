import { careTiming } from '../carePreferences'
import { defaultProfile } from '../agent'
import type { Place, Snapshot } from '../model'
import { activePath, isMove, currentActivity, currentReminder, prefersQuiet } from './index'
import { elapsedMs, dayKey, campusTime, timeOf } from '../time'
import { lessons, plusDays, slots, available } from '../timetable'
import { overlapsClass, todayPlan, recordedDuring } from '../dayPlanner'
import { careOffer } from '../guidance'

export type ReminderPlan = {
  kind: 'study' | 'nap' | 'break' | 'activity'
  session: string
  due: number
  silent: boolean
}

// The same absolute deadline survives re-renders, page switches and screen locking.
export function reminderPlan(
  state: Snapshot,
  place: Place | undefined,
  now: number,
): ReminderPlan | null {
  const { studyNotifications, napAlarm } = state.preferences
  const quietUntil = state.windDowns[0]?.quietUntil ?? 0
  if (state.runtime.activeRef?.kind === 'study') {
    const reminder = currentReminder(state)
    if (
      !studyNotifications ||
      reminder?.state !== 'scheduled' ||
      reminder.dueAt <= now ||
      reminder.dueAt < quietUntil
    )
      return null
    return {
      kind: 'study',
      session: reminder.studyId,
      due: reminder.dueAt,
      silent: prefersQuiet(state, place, reminder.dueAt),
    }
  }
  const a = currentActivity(state)
  if (!a || a.status !== 'active' || !a.plannedSec) return null
  const kind = a.kind === 'nap' || a.kind === 'break' ? a.kind : isMove(a) ? 'activity' : undefined
  if (
    !kind ||
    !(kind === 'nap'
      ? napAlarm
      : kind === 'activity'
        ? state.preferences.activityNotifications
        : studyNotifications)
  )
    return null
  const due = a.deadline ?? now + a.plannedSec * 1000 - elapsedMs(a.runningSpans, now)
  if (due <= now) return null
  const silent =
    due < quietUntil ||
    prefersQuiet(state, place ?? a.place, due) ||
    (a.kind === 'break' && !a.chime)
  return { kind, session: a.id, due, silent }
}

export type ExtraReminder = {
  kind: 'plan' | 'course' | 'bed' | 'care' | 'turn'
  session: string
  due: number
  expires: number
  silent: boolean
}
export type SystemReminder = ReminderPlan | ExtraReminder
export const descriptions: Record<SystemReminder['kind'], [string, string]> = {
  study: ['学习休息提醒', '做完手头这一步，歇一会儿吧。'],
  nap: ['午休时间到了', '轻触返回，核对午休记录。'],
  break: ['短休结束了', '轻触返回，继续刚才的任务。'],
  activity: ['运动计时到点', '轻触查看进度并核对记录。'],
  turn: ['步行折返提醒', '已到预计折返时间，请按实际情况决定。'],
  plan: ['日程提醒', '有一项安排即将开始或已到时间，轻触查看。'],
  course: ['课程提醒', '下一节课快开始了，请查看课表。'],
  bed: ['睡前收尾提醒', '轻触打开睡前收尾。'],
  care: ['杉团提醒', '有一条日常建议，轻触查看。'],
}
const minute = 60000
const horizon = 7
export function additionalReminders(
  state: Snapshot,
  place: Place | undefined,
  now: number,
): ExtraReminder[] {
  const p = state.preferences
  const list: ExtraReminder[] = []
  const today = dayKey(now)
  const table = state.timetable
  const a = currentActivity(state)
  const quiet = state.windDowns[0]?.quietUntil ?? 0
  const timer = reminderPlan(state, place, now)
  function add(
    kind: ExtraReminder['kind'],
    due: number,
    expires: number,
    session: string,
    silent = false,
  ) {
    if (Number.isSafeInteger(due) && due > now && expires > due)
      list.push({ kind, due, expires, session, silent })
  }
  if (timer?.kind === 'activity' && a?.route?.roundTrip && a.route.turnSec === undefined) {
    const due = now + a.route.minutes * minute - elapsedMs(a.runningSpans, now)
    add(
      'turn',
      due,
      Math.min(timer.due, due + 10 * minute),
      a.id,
      due < quiet || prefersQuiet(state, place ?? a.place, due),
    )
  }
  const active = activePath(state)
  // A fixed timer should not wipe the rest of the day's calendar.
  const end =
    a?.status === 'active' && a.plannedSec
      ? (a.deadline ?? now + a.plannedSec * 1000 - elapsedMs(a.runningSpans, now))
      : undefined
  const busyAt = (due: number) => !!active && (end === undefined || due < end)
  const plan = todayPlan(state, now)
  const pausedUntil = Math.max(
    state.agent?.deferUntil ?? 0,
    typeof p.homeAdvicePause === 'number' ? p.homeAdvicePause : 0,
  )
  const mutedToday = state.agent?.dismissed === today || p.homeAdvicePause === today
  const held = (at: number) => at < quiet || prefersQuiet(state, place, at)
  if (plan?.foregroundReminder && plan.times && p.planNotifications && !mutedToday) {
    const recorded = recordedDuring(state, plan, now)
    for (const [i, slot] of slots(plan).entries()) {
      const due = Math.max(slot.start, pausedUntil)
      if (
        busyAt(due) ||
        recorded[i] ||
        plan.done.includes(i) ||
        overlapsClass(state, plan, i) ||
        held(due) ||
        due >= slot.end
      )
        continue
      if (
        state.agent?.lastPrompt?.key ===
          plan.date + '-plan-' + plan.times[i] + '-' + plan.steps[i]!.kind &&
        state.agent.lastPrompt.handled
      )
        continue
      add('plan', due, Math.min(slot.end, due + 10 * minute), 'plan-' + slot.start)
    }
  }
  for (let offset = 0; offset < horizon; offset++) {
    const date = plusDays(today, offset)
    if (table && p.courseNotifications) {
      for (const lesson of lessons(table, date)) {
        const due = lesson.start - table.travel * minute
        if (due < quiet || (a?.kind === 'nap' && busyAt(due))) continue
        add(
          'course',
          due,
          Math.min(lesson.end, lesson.start + 5 * minute),
          'course-' + lesson.start,
          busyAt(due) || prefersQuiet(state, place, due),
        )
      }
    }
    if (p.bedNotifications && p.closeTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(p.closeTime)) {
      const due = campusTime(date + 'T' + p.closeTime)
      const last = state.windDowns[0]
      if (due < quiet || (last && dayKey(last.closedAt) === date) || (a && busyAt(due))) continue
      add(
        'bed',
        due,
        due + 30 * minute,
        'bed-' + date,
        prefersQuiet(state, place, due) || busyAt(due),
      )
    }
  }
  if (p.careNotifications && !active && !mutedToday) {
    const times = [
      pausedUntil,
      ...['10:00', '16:00'].map((t) => campusTime(today + 'T' + t)),
    ].filter((t) => t >= pausedUntil)
    for (const due of times) {
      if (
        due <= now ||
        dayKey(due) !== today ||
        held(due) ||
        timeOf(due) < '07:00' ||
        timeOf(due) >= '22:30'
      )
        continue
      const gap = table && available(table, due)
      if (gap && (gap.inClass || (gap.minutes ?? 60) < 5)) continue
      const offer = careOffer(state, due, place)
      if (offer && state.agent?.lastPrompt?.key === offer.key) continue
      if (offer?.scheduled || (!offer && !(p.showHomeAdvice && p.homeAdvicePause === due))) continue
      if (
        list.some(
          (x) =>
            Math.abs(x.due - due) <
            (x.kind === 'care' ? careTiming(state.agent ?? defaultProfile, due).interval : 15) *
              minute,
        )
      )
        continue
      add('care', due, due + 10 * minute, 'care-' + due)
    }
  }
  // Keep the entire timer independent. Suppress competing nudges around a deadline.
  const sorted = list.sort((a, b) => a.due - b.due)
  return sorted
    .filter(
      (x, i) =>
        !(timer && Math.abs(x.due - timer.due) < minute && x.kind !== 'turn') &&
        !sorted.slice(0, i).some((prev) => prev.kind === x.kind && prev.due === x.due),
    )
    .slice(0, 96)
}
export function notificationTarget(
  state: Snapshot,
  kind: string | undefined,
  session: string,
  now: number,
) {
  if (!session) return
  if (kind === 'plan' || kind === 'course') {
    const table = state.timetable
    if (kind === 'plan') {
      const plan = todayPlan(state, now)
      if (
        !state.preferences.planNotifications ||
        !plan?.foregroundReminder ||
        !plan.times ||
        !slots(plan).some(
          (slot, i) =>
            'plan-' + slot.start === session &&
            !plan.done.includes(i) &&
            !overlapsClass(state, plan, i) &&
            slot.start <= now &&
            slot.end > now,
        )
      )
        return
    } else if (
      !state.preferences.courseNotifications ||
      !table ||
      ![dayKey(now), plusDays(dayKey(now), 1)].some((d) =>
        lessons(table, d).some(
          (l) =>
            'course-' + l.start === session &&
            l.start - table.travel * minute <= now &&
            Math.min(l.end, l.start + 5 * minute) > now,
        ),
      )
    )
      return
    return '/today/schedule'
  }
  if (kind === 'bed')
    return state.preferences.bedNotifications &&
      state.preferences.closeTime &&
      session === 'bed-' + dayKey(now) &&
      campusTime(dayKey(now) + 'T' + state.preferences.closeTime) <= now &&
      dayKey(state.windDowns[0]?.closedAt ?? 0) !== dayKey(now)
      ? '/wind-down'
      : undefined
  if (kind === 'care') {
    const due = Number(session.slice(5))
    return state.preferences.careNotifications &&
      session.startsWith('care-') &&
      due <= now &&
      now < due + 10 * minute &&
      !activePath(state) &&
      state.agent?.dismissed !== dayKey(now)
      ? '/agent'
      : undefined
  }
  if (kind && !['study', 'break', 'nap', 'activity', 'turn'].includes(kind)) return
  if (session === state.runtime.activeRef?.id) return activePath(state) ?? undefined
}
