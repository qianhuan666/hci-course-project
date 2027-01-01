import type { Snapshot } from './model'
import { activeMemories, defaultProfile, type Reaction } from './agent'
import { type HealthAction, type HealthPlan, planSchema } from './wellbeing'
import { dayKey, campusTime, timeOf } from './time'
import { slots, midnight, DAY, freeMinutes, type Slot } from './planTime'
import { dailySummary, isMove } from './selectors'
import { goalsAt, weeklyMovement } from './selectors/progress'
import { usageDay } from './selectors/usage'
import type { WeatherSnapshot } from './weather'

const minute = 60000
export const paceText: Record<Reaction, string> = {
  很合适: '维持标准节奏，每段学习 25 分钟，间隔 5 分钟。',
  有点紧张: '缩短学习段至 20 分钟，间隔增至 10 分钟。',
  过于轻松: '延长学习段至 35 分钟，间隔 5 分钟。',
  不符合习惯: '先只安排你填写的目标，跳过自动搭配的运动与休息。',
}
export function todayPlan(s: Snapshot, now: number) {
  return s.healthPlan?.date === dayKey(now) ? s.healthPlan : undefined
}
// Match actual time within a scheduled block only. A check mark never creates a timed record.
export function recordedDuring(s: Snapshot, p: HealthPlan, now: number): number[] {
  if (!p.times) return p.steps.map(() => 0)
  const ranges = slots(p)
  const use = usageDay(s, p.date, now)
  return ranges.map((slot, i) => {
    const kind = p.steps[i]!.kind
    const intersection = ({ start, end }: Slot) =>
      Math.max(0, Math.min(slot.end, end, now) - Math.max(slot.start, start))
    if (kind === 'study') {
      const timed = use.items
        .filter((x) => x.kind === 'study')
        .reduce((sum, x) => sum + intersection(x), 0)
      const backfill = s.breaks
        .filter((b) => b.mode === 'backfill' && b.confirmedAt !== null && b.deductSec)
        .reduce((sum, b) => {
          const end = b.windowEnd ?? now
          return (
            sum +
            (intersection({ start: b.windowStart, end }) * (b.deductSec ?? 0) * 1000) /
              Math.max(1, end - b.windowStart)
          )
        }, 0)
      return Math.floor(Math.max(0, timed - backfill) / 1000)
    }
    return s.activities
      .filter(
        (a) =>
          a.status === 'confirmed' && a.kind === kind && a.startedAt !== null && a.endedAt !== null,
      )
      .reduce((sum, a) => {
        const spans = a.runningSpans.length
          ? a.runningSpans
          : [{ start: a.startedAt!, end: a.endedAt! }]
        const elapsed = spans.reduce((n, v) => n + (v.end ?? now) - v.start, 0)
        const share =
          spans.reduce((n, v) => n + intersection({ start: v.start, end: v.end ?? now }), 0) /
          Math.max(1, elapsed)
        return sum + Math.floor((a.actualSec ?? 0) * share)
      }, 0)
  })
}
export function reviewDay(s: Snapshot, now: number) {
  const plan = todayPlan(s, now)
  const summary = dailySummary(s, now)
  const usage = usageDay(s, dayKey(now), now)
  const groups = ['学习', '运动', '休息']
  const totals = [
    usage.learning,
    summary.moveSec,
    summary.activities.filter((a) => !isMove(a)).reduce((n, a) => n + (a.actualSec ?? 0), 0),
  ]
  const planned = groups.map(() => 0)
  plan?.steps.forEach((a) => {
    const i = a.kind === 'study' ? 0 : a.kind === 'walk' || a.kind === 'run' ? 1 : 2
    planned[i]! += a.minutes
  })
  return {
    plan,
    rows: groups.map((label, i) => ({ label, planned: planned[i]!, actual: totals[i]! })),
    matched: plan ? recordedDuring(s, plan, now) : [],
    timer: usage.timer,
    extra: usage.extra,
  }
}

export function needsShift(s: Snapshot, now: number) {
  const p = todayPlan(s, now)
  if (!p?.times) return false
  const actual = recordedDuring(s, p, now)
  return slots(p).some((slot, i) => !p.done.includes(i) && !actual[i] && slot.end <= now)
}
export type DayInput = {
  rhythm?: Rhythm
  goal: string
  start: string
  until: string
  delay: number
  study: number
  maxDuration?: number
  rounds: number
  nap: number
  movement: number
  rest: number
  evening: boolean
  remind: boolean
}
export const rhythms = ['恢复日', '均衡日', '专注日'] as const
export type Rhythm = (typeof rhythms)[number]
export function withRhythm(input: DayInput, rhythm: Rhythm): DayInput {
  const preset = {
    恢复日: { study: 0, rounds: 1, rest: 10, movement: 0 },
    均衡日: { study: 25, rounds: 1, rest: 5, movement: 15 },
    专注日: { study: 35, rounds: 2, rest: 10, movement: 10 },
  }[rhythm]
  return {
    ...input,
    ...preset,
    rhythm,
    goal:
      rhythm === '恢复日' && input.goal === '自主学习'
        ? '留点时间休息'
        : input.goal === '留点时间休息'
          ? '自主学习'
          : input.goal,
  }
}
export function defaults(s: Snapshot, now: number, request = ''): DayInput {
  const date = dayKey(now),
    profile = s.agent ?? defaultProfile
  const memories = activeMemories(profile, date)
  const pref = memories.find((m) => m.kind === 'study' && !/不|避免/.test(m.text))
  const goal = memories.find((m) => m.kind === 'goal')
  const summary = dailySummary(s, now)
  const energy = summary.morning?.energy
  const sleepTarget = s.preferences.sleepTarget
  const shortSleep =
    sleepTarget &&
    summary.sleep.length &&
    summary.sleepSec * 1000 <
      (campusTime(date + 'T' + sleepTarget.wake) - campusTime(date + 'T' + sleepTarget.bed) + DAY) %
        DAY
  const pace = profile.memoryOn ? profile.pace?.value : undefined
  const tired =
    shortSleep ||
    summary.feedback?.answer === '身体疲惫' ||
    /没睡好|很累|有点累|困了/.test(request) ||
    (energy !== undefined && energy <= 2)
  const explicitEvening = /晚上|晚间/.test(request) && !/不想晚上|晚上不|不要晚上/.test(request)
  const budget = freeMinutes(request)
  const afternoon =
    /安排(?:一下)?下午|下午的安排/.test(request) || (!!budget && request.includes('下午'))
  const evening = explicitEvening || (!afternoon && !!pref && /晚上|晚间/.test(pref.text))
  const earliest = Math.min(
    midnight(date) + DAY - minute,
    Math.ceil(now / minute) * minute + 5 * minute,
  )
  const focus = /(?:复习|学习)([^，。！？,\s]{1,24})/.exec(request)?.[0].replace(/\d+分钟.*$/, '')
  const time = /(?:学习|复习)[^，。！？,\d]{0,24}(\d+)\s*分钟/.exec(request)
  const weekly = weeklyMovement(s, now)
  const target = goalsAt(s, now)
  const met =
    target &&
    !target.paused &&
    (target.current.unit === 'count' ? weekly.count : weekly.seconds / 60) >= target.current.target
  const noExtra = pace === '不符合习惯'
  const from = Math.max(
    earliest,
    afternoon ? campusTime(date + 'T13:00') : budget && evening ? campusTime(date + 'T19:00') : 0,
  )
  const cutoff = afternoon
    ? '18:00'
    : s.preferences.closeTime?.match(/^(?:[01]\d|2[0-3]):[0-5]\d$/) &&
        s.preferences.closeTime > '17:00'
      ? s.preferences.closeTime
      : '23:59'
  const until = budget
    ? timeOf(Math.min(from + budget * minute, campusTime(date + 'T' + cutoff)))
    : cutoff
  const input: DayInput = {
    goal: (focus || goal?.text || '自主学习').slice(0, 60),
    start: timeOf(from),
    until,
    delay: 15,
    rounds: /全天|一整天/.test(request) && timeOf(now) < '16:00' && !evening && !noExtra ? 2 : 1,
    nap:
      /午休|午睡/.test(request) && !/不要午休|不午睡/.test(request) && timeOf(now) < '13:45'
        ? 15
        : 0,
    study: time
      ? Number(time[1])
      : tired || pace === '有点紧张'
        ? 20
        : pace === '过于轻松'
          ? 35
          : 25,
    movement:
      noExtra || met || memories.some((m) => /不想步行|不要散步|不安排运动/.test(m.text)) ? 0 : 15,
    rest: noExtra ? 0 : tired || pace === '有点紧张' ? 10 : 5,
    evening,
    remind: todayPlan(s, now)?.foregroundReminder ?? false,
  }
  if (budget) {
    const room = Math.max(
      0,
      Math.floor((campusTime(date + 'T' + until) - from) / minute) - input.nap,
    )
    if ((input.study + input.rest) * input.rounds > room) input.rounds = 1
    if (!time && input.study + input.rest > room) {
      input.rest = Math.min(input.rest, Math.floor(room / 4))
      input.study = room - input.rest
    }
    input.movement = Math.min(
      input.movement,
      Math.max(0, room - (input.study + input.rest) * input.rounds),
    )
  }
  return input
}
export type Preview = {
  plan: HealthPlan
  input: DayInput
  prior?: HealthPlan
  locked: number[]
  reasons: string[]
  shift: boolean
  until: number
}
export type Outcome = { preview: Preview; issue?: never } | { issue: string; preview?: never }
const noRoom = '当天空档不足。请缩短时长、调整起止时间，或保留原计划。'
export function buildDay(
  s: Snapshot,
  now: number,
  input: DayInput,
  shift: boolean,
  weather?: WeatherSnapshot,
): Outcome {
  const date = dayKey(now),
    prior = todayPlan(s, now)
  const { goal, start, until, delay, study, movement, rest, evening, remind, rounds, nap } = input
  const at = (t: string) => campusTime(date + 'T' + t)
  const end = at(until)
  const earliest =
    Math.max(at(start), Math.ceil(now / minute) * minute) + (shift ? delay * minute : 0)
  if (!Number.isFinite(end) || !Number.isFinite(earliest) || earliest >= end)
    return { issue: '请设置今天尚未结束的可用时段。' }
  if (shift && !prior) return { issue: '今天还没有计划，请先生成。' }
  if (shift && (!Number.isInteger(delay) || delay < 0 || delay > 360))
    return { issue: '请填写 0 至 360 分钟的延期时间。' }
  const reasons = ['按你确认的可用时段安排学习、运动和休息。']
  const profile = s.agent ?? defaultProfile
  const summary = dailySummary(s, now)
  const locked: number[] = []
  const actual = prior ? recordedDuring(s, prior, now) : []
  const old = prior?.times ? slots(prior) : []
  if (prior) {
    prior.steps.forEach((_, i) => {
      if (prior.done.includes(i) || actual[i]) locked.push(i)
    })
    if (!shift && locked.length)
      return { issue: '已有勾选或执行记录，请使用“顺延待办”保留这些安排。' }
    if (shift && locked.length && !prior.times)
      return { issue: '已勾选的计划没有原始时段，请在健康计划中核对进度后重新规划。' }
  }
  const tasks: HealthAction[] = []
  const targets = new Map<number, number>()
  if (shift) {
    if (
      input.maxDuration !== undefined &&
      (!Number.isInteger(input.maxDuration) || input.maxDuration < 1 || input.maxDuration > 180)
    )
      return { issue: '时长上限需为 1 至 180 分钟。' }
    tasks.push(
      ...prior!.steps.map((item, i) =>
        locked.includes(i) || !input.maxDuration
          ? item
          : { ...item, minutes: Math.min(input.maxDuration, item.minutes) },
      ),
    )
    if (input.maxDuration) reasons.push('按你的要求，每项待办最多 ' + input.maxDuration + ' 分钟。')
    reasons.push('保留勾选和已有对应记录的时段，仅顺延其余待办。')
  } else {
    if (
      !goal.trim() ||
      goal.trim().length > 60 ||
      ![1, 2].includes(rounds) ||
      ![study, movement, rest, nap].every((v) => Number.isInteger(v) && v >= 0 && v <= 180) ||
      study + movement + rest + nap === 0 ||
      (study + rest) * rounds + movement + nap > 360
    )
      return { issue: '请填写目标，各项为 0 至 180 分钟，合计 1 至 360 分钟。' }
    const light =
      weather && (weather.precipitation > 0 || weather.code >= 51 || weather.temperature >= 32)
    const walk: HealthAction = {
      kind: 'walk',
      title: light || !weather ? '室内步行' : '轻松步行',
      minutes: movement,
    }
    const session = () => {
      if (study) tasks.push({ kind: 'study', title: goal.trim(), minutes: study })
      if (rest) tasks.push({ kind: 'break', title: '离屏短休', minutes: rest })
    }
    if (!evening && (!nap || earliest < at('11:00'))) session()
    if (nap) {
      targets.set(tasks.length, at('12:00'))
      tasks.push({ kind: 'nap', title: '午休', minutes: nap })
    }
    if (movement) tasks.push(walk)
    if (evening || (nap && earliest >= at('11:00'))) session()
    if (rounds === 2 && (study || rest)) {
      const start = Math.max(earliest, evening ? at('19:00') : earliest)
      targets.set(tasks.length, start + Math.floor((end - start) / minute / 2) * minute)
      session()
      reasons.push('两轮学习尽量分散在可用时段的前后半段。')
    }
    if (input.rhythm) reasons.push(input.rhythm + ' · 只作用于今天，按你核对后的时长排期。')
    if (movement)
      reasons.push(
        weather
          ? light
            ? '当前天气有降水或高温，优先室内活动。'
            : '步行参考当前校园天气，出发前请再确认。'
          : '天气暂不可用，步行默认安排在室内。',
      )
    if (evening && study) reasons.push('按晚间复习设置，学习安排在 19:00 后。')
    if (summary.sleep.length)
      reasons.push(
        '今早的睡眠记录合计 ' +
          Math.round(summary.sleepSec / 60) +
          ' 分钟' +
          (s.preferences.sleepTarget ? '，已对照个人作息目标。' : '。'),
      )
    if (summary.morning?.energy)
      reasons.push('今天的精力自评为 ' + summary.morning.energy + ' / 5。')
    if (profile.memoryOn && profile.pace)
      reasons.push('已确认的反馈「' + profile.pace.value + '」用于生成初始时长，表单修改优先。')
    if (activeMemories(profile, date).length) reasons.push('初始目标和时段参考已启用的本机偏好。')
  }
  const times: string[] = []
  let cursor = earliest
  for (const [i, a] of tasks.entries()) {
    const prev = old[i]
    if (locked.includes(i) && prev) {
      if (i > 0 && at(times[i - 1]!) + tasks[i - 1]!.minutes * minute > prev.start)
        return { issue: noRoom }
      times.push(timeOf(prev.start))
      cursor = Math.max(cursor, prev.end)
      continue
    }
    if (shift && prev) cursor = Math.max(cursor, prev.start + delay * minute)
    if (!shift && a.kind === 'study' && evening) cursor = Math.max(cursor, at('19:00'))
    const span = a.minutes * minute
    const preferred = targets.get(i)
    const next = Math.max(cursor, preferred ?? 0)
    const remaining = tasks.slice(i).reduce((n, x) => n + x.minutes * minute, 0)
    cursor = preferred && a.kind !== 'nap' && next + remaining > end ? cursor : next
    if (!shift && a.kind === 'nap' && cursor + span > at('14:30'))
      return { issue: '午间没有足够空档，请缩短午休或填 0 跳过。' }
    if (cursor + span > end) return { issue: noRoom }
    times.push(timeOf(cursor))
    cursor += span
  }
  const plan: HealthPlan = {
    date,
    goal: shift ? prior!.goal : goal.trim(),
    steps: tasks,
    times,
    done: shift ? prior!.done : [],
    budget: shift ? prior!.budget : tasks.reduce((n, x) => n + x.minutes, 0),
    foregroundReminder: remind,
  }
  return { preview: { plan, input, prior: s.healthPlan, locked, reasons, shift, until: end } }
}
export function checkDay(s: Snapshot, now: number, d: Preview) {
  if (s.agent?.permission === 'suggest') return '仅建议模式下不能采纳，仍可查看预览。'
  if (dayKey(now) !== d.plan.date) return '已跨日，请重新规划。'
  if (JSON.stringify(s.healthPlan) !== JSON.stringify(d.prior))
    return '原计划已有变化，请重新生成。'
  const p = d.plan
  if (!p.times || !planSchema.safeParse(p).success)
    return '请检查起止时间、时长和顺序，各段不能重叠。'
  const prior = todayPlan(s, now)
  const matched = prior ? recordedDuring(s, prior, now) : []
  if (matched.some((n, i) => n > 0 && !d.locked.includes(i)))
    return '已有新的执行记录，请重新规划。'
  for (const [i, slot] of slots(p).entries()) {
    if (d.locked.includes(i)) continue
    if (
      slot.start <
        Math.max(
          campusTime(d.plan.date + 'T' + d.input.start),
          Math.floor(now / minute) * minute,
        ) ||
      slot.end > d.until
    )
      return '时段已过或超出截止时间，请修改时间。'
  }
}
