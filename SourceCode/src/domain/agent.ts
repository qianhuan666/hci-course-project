import { z } from 'zod'

export const memoryLabels = {
  study: '学习偏好',
  movement: '运动偏好',
  goal: '阶段目标',
  routine: '生活习惯',
}
export const memoryInput = z
  .object({
    text: z.string().trim().min(1).max(100),
    kind: z.enum(['study', 'movement', 'goal', 'routine']),
    until: z.iso.date().optional(),
  })
  .strict()
export const memorySchema = memoryInput.extend({
  id: z.string().min(1),
  source: z.enum(['chat', 'manual']),
  topic: z.enum(['学习时段', '运动偏好', '作息变化', '常用场景', '当前目标']).optional(),
  confirmedAt: z.number().int().nonnegative(),
  enabled: z.boolean(),
})
export type Memory = z.infer<typeof memorySchema>
export type MemoryInput = z.infer<typeof memoryInput>
export const reactions = ['很合适', '有点紧张', '过于轻松', '不符合习惯'] as const
export type Reaction = (typeof reactions)[number]
// Preserve the effective opt-in of legacy profiles. Navigation no longer depends on mode.
export const profileSchema = z
  .object({
    mode: z.enum(['manual', 'agent']).default('manual'),
    permission: z.enum(['suggest', 'confirm']).default('confirm'),
    memoryOn: z.boolean().default(true),
    care: z.boolean().optional(),
    emotionalCare: z.boolean().optional(),
    adaptCare: z.boolean().optional(),
    careResponses: z
      .array(
        z
          .object({
            at: z.number().int().nonnegative(),
            choice: z.enum(['accept', 'later', 'dismiss']),
          })
          .strict(),
      )
      .max(12)
      .optional(),
    frequency: z.enum(['30', '60', '120']).optional(),
    dismissed: z.iso.date().optional(),
    previousPace: z.object({ date: z.iso.date(), value: z.enum(reactions) }).optional(),
    deferUntil: z.number().int().nonnegative().optional(),
    lastPrompt: z
      .object({
        key: z.string().max(200),
        at: z.number().int().nonnegative(),
        handled: z.boolean(),
        surface: z.string().max(40).optional(),
      })
      .optional(),
    reaction: z.object({ date: z.iso.date(), value: z.enum(reactions) }).optional(),
    pace: z.object({ date: z.iso.date(), value: z.enum(reactions) }).optional(),
    memories: z.array(memorySchema).max(100).default([]),
  })
  .strict()
  .refine((p) => new Set(p.memories.map((m) => m.id)).size === p.memories.length)
  .transform((p) => ({ ...p, care: p.care ?? p.mode === 'agent' }))
export type Profile = z.infer<typeof profileSchema>
export const defaultProfile = profileSchema.parse({})
export function activeMemories(p: Profile, date: string) {
  return p.memoryOn ? p.memories.filter((m) => m.enabled && (!m.until || m.until >= date)) : []
}
