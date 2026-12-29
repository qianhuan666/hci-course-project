import { activeMemories, defaultProfile, type Profile } from './agent'
import type { Snapshot } from './model'
import { dayKey } from './time'
import { DAY } from './timetable'

type Choice = NonNullable<Profile['careResponses']>[number]['choice']
const week = 7 * DAY
export function recordCare(p: Profile, choice: Choice, now: number): Partial<Profile> {
  if (!p.memoryOn || !p.adaptCare) return {}
  const recent = (p.careResponses ?? []).filter((v) => v.at <= now && v.at > now - week)
  return { careResponses: [{ at: now, choice }, ...recent.slice(0, 11)] }
}
export function careTiming(p: Profile, now: number) {
  const base = Number(p.frequency ?? 60)
  const recent =
    p.memoryOn && p.adaptCare
      ? (p.careResponses ?? []).filter((v) => v.at <= now && v.at > now - week)
      : []
  const slowed = recent.length >= 2 && recent.slice(0, 2).every((v) => v.choice !== 'accept')
  return { interval: slowed ? base * 2 : base, slowed, last: recent[0] }
}

const names = {
  break: '离屏短休',
  walk: '步行',
  nap: '午休',
  stretch: '肩颈放松',
  breathing: '呼吸练习',
}
export type RecoveryKind = keyof typeof names
function recoveryKind(kind: string): kind is RecoveryKind {
  return Object.hasOwn(names, kind)
}
// Read original records at recommendation time so edits, deletion and consent take effect immediately.
export function carePreferences(state: Snapshot, now: number) {
  const p = state.agent ?? defaultProfile
  const timing = careTiming(p, now)
  const enabled = !!(p.memoryOn && p.adaptCare)
  const rows = new Map<
    RecoveryKind,
    { kind: RecoveryKind; title: string; better: number; worse: number; total: number }
  >()
  if (enabled) {
    const recent = state.checkIns.filter(
      (c) =>
        c.phase === 'after' &&
        c.activityId &&
        c.answer &&
        c.answer !== '不确定' &&
        c.recordedAt <= now &&
        c.recordedAt > now - week,
    )
    const ids = new Map(
      state.activities
        .filter(
          (a) =>
            a.status === 'confirmed' &&
            a.endedAt != null &&
            a.endedAt <= now &&
            a.endedAt > now - week,
        )
        .map((a) => [a.id, a.kind]),
    )
    const seen = new Set<string>()
    for (const c of recent) {
      const kind = ids.get(c.activityId!)
      if (!kind || !recoveryKind(kind) || seen.has(c.activityId!)) continue
      seen.add(c.activityId!)
      const row = rows.get(kind) ?? { kind, title: names[kind], better: 0, worse: 0, total: 0 }
      row.total++
      if (c.answer === '舒服些了' || c.answer === '精神多了') row.better++
      if (c.answer === '更累了') row.worse++
      rows.set(kind, row)
    }
  }
  const good = (kind: RecoveryKind) => {
    const row = rows.get(kind)
    return !!row && row.better >= 2 && row.better > row.total / 2
  }
  const avoid = (kind: RecoveryKind) => {
    const row = rows.get(kind)
    return !!row && row.worse >= 2 && row.worse >= row.total / 2
  }
  const preferences = enabled
    ? activeMemories(p, dayKey(now)).filter((m) => m.kind === 'movement' || m.kind === 'routine')
    : []
  const mentions = preferences.filter((m) => /散步|步行|走走/.test(m.text))
  const skipWalk = mentions.some((m) => /不|拒绝|避免|少|暂停|别/.test(m.text))
  const likesWalk = !skipWalk && mentions.some((m) => /喜欢|偏好|想|习惯/.test(m.text))
  const walkFirst =
    !skipWalk && !avoid('walk') && (likesWalk || avoid('break') || (good('walk') && !good('break')))
  const reason = skipWalk
    ? '已按你确认的偏好避开步行。'
    : avoid('walk')
      ? '最近 7 天有多次步行后感觉更累，先换种方式。'
      : likesWalk
        ? '你在记忆中提到喜欢步行。'
        : avoid('break')
          ? '最近 7 天有多次短休后感觉更累，先换种方式。'
          : walkFirst
            ? '最近 7 天有 ' + rows.get('walk')!.better + ' 次步行后你感觉舒服些了。'
            : good('break')
              ? '最近 7 天有 ' + rows.get('break')!.better + ' 次短休后你感觉舒服些了。'
              : ''
  return {
    ...timing,
    enabled,
    rows: [...rows.values()],
    reason,
    walkFirst,
    skipWalk: skipWalk || avoid('walk'),
    skipBreak: avoid('break'),
    skipNap: avoid('nap'),
  }
}
