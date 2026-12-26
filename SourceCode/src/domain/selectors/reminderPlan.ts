import type { Place, Snapshot } from '../model'
import { currentActivity, currentReminder, prefersQuiet } from './index'
import { elapsedMs } from '../time'

export type ReminderPlan = {
  kind: 'study' | 'nap' | 'break'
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
  if (!a || a.status !== 'active' || !a.plannedSec || (a.kind !== 'nap' && a.kind !== 'break'))
    return null
  if (a.kind === 'nap' ? !napAlarm : !studyNotifications) return null
  const due = a.deadline ?? now + a.plannedSec * 1000 - elapsedMs(a.runningSpans, now)
  if (due <= now) return null
  const silent =
    due < quietUntil ||
    prefersQuiet(state, place ?? a.place, due) ||
    (a.kind === 'break' && !a.chime)
  return { kind: a.kind, session: a.id, due, silent }
}
