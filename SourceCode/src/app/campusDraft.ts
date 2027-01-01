import { campusSession, segmentLimitMs, type Run, type Module } from '../domain/campusSession'
import type { Options } from '../domain/campusCourses'
import { z } from 'zod'
// A tab-local draft never starts a camera, resumes time or becomes a health record by itself.
const key = 'campus-health.grove.draft'
const draft = z.object({
  data: campusSession,
  index: z.number().int().nonnegative(),
  spans: z.array(z.object({ start: z.number(), end: z.number() })),
  status: z.enum(['review', 'paused']),
  studyId: z.string().optional(),
  tracking: z.boolean().optional(),
  marker: z.boolean().optional(),
  options: z.object({
    course: z.string(),
    minutes: z.number().int().min(0).max(5),
    cycle: z.number(),
    spot: z.number(),
    route: z.string(),
    seated: z.boolean(),
    small: z.boolean(),
    destination: z.boolean().optional(),
    excluded: z.array(z.number()).optional(),
  }),
  time: z.number(),
})
export function readDraft(type: Module, now: number) {
  try {
    const saved = draft.safeParse(JSON.parse(sessionStorage.getItem(key) ?? 'null'))
    if (!saved.success) return
    const { time, options, ...run } = saved.data
    if (
      now < time ||
      now - time > 3600000 ||
      !run.data.segments[run.index] ||
      run.data.module !== type
    )
      return
    if (
      run.data.segments.some((p) => p.ms > segmentLimitMs(p)) ||
      run.spans.some((s) => s.end < s.start || s.end > now)
    )
      return
    if (type === 'wake' && ![1, 3, 5].includes(options.minutes)) return
    return { run: { ...run, since: null }, options }
  } catch {
    return
  }
}
export function storeDraft(run: Run, options: Options, time: number) {
  if (run.tour) return
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        ...run,
        options,
        time,
        status: run.status === 'review' ? 'review' : 'paused',
        since: null,
      }),
    )
  } catch {
    /* Storage is optional. */
  }
}
export function clearDraft() {
  try {
    sessionStorage.removeItem(key)
  } catch {
    /* No storage. */
  }
}
