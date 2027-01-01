// Read-only compatibility for snapshots exported while course import was available.
import { z } from 'zod'
import { clock, plusDays, weekday } from './planTime'
const courseSchema = z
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
export const timetableSchema = z
  .object({
    term: z.iso.date().refine((v) => weekday(v) === 0 && v >= '2000-01-01' && v <= '2099-12-31'),
    travel: z.number().int().min(0).max(180),
    courses: z.array(courseSchema).max(500),
  })
  .refine((t) => new Set(t.courses.map((c) => c.id)).size === t.courses.length)
