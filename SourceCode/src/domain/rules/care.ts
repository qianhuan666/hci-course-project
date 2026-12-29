import { profileSchema } from '../agent'
import { tableIssue, timetableSchema } from '../timetable'
import type { CareCommand, Stamp } from '../commands'
import type { Snapshot } from '../model'
import { dayKey } from '../time'
import { diaryEntry, fitSchema, planSchema } from '../wellbeing'
import { touch } from './shared'

export function careRule(s: Snapshot, c: CareCommand, { now }: Stamp) {
  switch (c.type) {
    case 'agentProfile': {
      const parsed = profileSchema.safeParse(c.profile)
      if (parsed.success) s.agent = parsed.data
      return
    }
    case 'timetable': {
      if (!tableIssue(c.table)) s.timetable = timetableSchema.parse(c.table)
      return
    }
    case 'diary': {
      if (c.date > dayKey(now)) return
      const rest = (s.diary ?? []).filter((e) => e.date !== c.date)
      if (!c.entry) {
        s.diary = rest
        return
      }
      const valid = diaryEntry.safeParse(c.entry)
      if (valid.success && valid.data.date === c.date) s.diary = [valid.data, ...rest]
      return
    }
    case 'editStress': {
      const row = s.stress.find((v) => v.id === c.id)
      const reason = c.reason.trim()
      if (row && reason && reason.length <= 60) {
        row.reason = reason
        touch(row, now)
      }
      return
    }
    case 'healthPlan': {
      if (!c.plan) {
        delete s.healthPlan
        return
      }
      const valid = planSchema.safeParse(c.plan)
      if (valid.success && valid.data.date === dayKey(now)) s.healthPlan = valid.data
      return
    }
    case 'fit': {
      const after = s.checkIns.find(
        (r) => r.activityId === c.activityId && r.phase === 'after' && r.answer,
      )
      if (!after || !s.activities.some((a) => a.id === c.activityId && a.status === 'confirmed'))
        return
      if (!c.fit) delete after.fit
      else {
        const parsed = fitSchema.safeParse(c.fit)
        if (!parsed.success) return
        after.fit = parsed.data
      }
      touch(after, now)
    }
  }
}
