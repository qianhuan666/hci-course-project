import { carePreferences, careTiming } from './carePreferences'
import type { Place, Snapshot } from './model'
import { dayKey, timeOf } from './time'
import { available, emptyTable, slots, midnight, DAY } from './timetable'
import { activePath, dailySummary, isMove, prefersQuiet, studySeconds } from './selectors'
import { goalsAt } from './selectors/progress'
import { todayPlan, overlapsClass, recordedDuring } from './dayPlanner'
import { activeMemories, defaultProfile } from './agent'
import { examActive, type HealthAction } from './wellbeing'

export function healthFacts(s: Snapshot, now: number) {
  const summary = dailySummary(s, now)
  const study = s.studies.find(
    (v) => v.endedAt != null && v.endedAt <= now && dayKey(v.endedAt) === dayKey(now),
  )
  const facts: { label: string; value: string; detail: string }[] = []
  if (summary.feedback?.answer)
    facts.push({
      label: '今日感受',
      value: summary.feedback.answer,
      detail: timeOf(summary.feedback.recordedAt) + ' 本人自评',
    })
  if (summary.morning?.energy && s.preferences.morningAdviceDate === dayKey(now))
    facts.push({
      label: '晨间精力',
      value: summary.morning.energy + ' / 5',
      detail:
        (summary.morning.energyAt ? timeOf(summary.morning.energyAt) + ' ' : '') + '今天的晨间自评',
    })
  if (study?.endedAt)
    facts.push({
      label: '上次学习',
      value: Math.floor(studySeconds(s, study, now) / 60) + ' 分钟',
      detail: timeOf(study.endedAt) + ' 结束的学习计时',
    })
  if (summary.sleep.length)
    facts.push({
      label: '睡眠',
      value:
        Math.floor(summary.sleepSec / 3600) +
        ' 小时 ' +
        Math.floor((summary.sleepSec % 3600) / 60) +
        ' 分',
      detail: '今天醒来的睡眠记录合计',
    })
  if (summary.movement.some((a) => a.actualSec !== null))
    facts.push({
      label: '活动',
      value:
        summary.moveSec < 60 ? summary.moveSec + ' 秒' : Math.floor(summary.moveSec / 60) + ' 分钟',
      detail: '今天已确认的运动记录',
    })
  return facts
}
export function careOffer(s: Snapshot, now: number, place?: Place, limit?: number) {
  const p = s.agent ?? defaultProfile
  const date = dayKey(now)
  const pause = s.preferences.homeAdvicePause
  if (
    activePath(s) ||
    prefersQuiet(s, place, now) ||
    (s.windDowns[0]?.quietUntil ?? 0) > now ||
    p.dismissed === date ||
    (p.deferUntil ?? 0) > now ||
    pause === date ||
    (typeof pause === 'number' && pause > now)
  )
    return
  const gap = available(s.timetable ?? emptyTable(date), now, limit)
  if (gap.inClass || gap.minutes === 0) return
  const plan = todayPlan(s, now)
  const schedule = plan?.times ? slots(plan) : []
  const active = schedule.findIndex((r) => r.start <= now && now < r.end)
  const next = schedule.find((r) => r.start > now)
  const free = Math.min(
    gap.minutes ?? Infinity,
    next ? Math.floor((next.start - now) / 60000) : Infinity,
  )
  const actions: HealthAction[] = []
  let reason: string, key: string
  let basis = ''
  let scene: 'morning' | 'tired' | 'study' | 'movement' | 'support' | undefined
  if (plan && active >= 0) {
    const a = plan.steps[active]!
    if (
      !plan.foregroundReminder ||
      plan.done.includes(active) ||
      overlapsClass(s, plan, active) ||
      recordedDuring(s, plan, now)[active]
    )
      return
    key = date + '-plan-' + plan.times![active] + '-' + a.kind
    reason = '日程到了 · ' + plan.times![active] + ' – ' + timeOf(schedule[active]!.end)
    const remaining = Math.ceil((schedule[active]!.end - now) / 60000)
    actions.push({ ...a, minutes: Math.min(a.minutes, remaining) })
  } else {
    if (!p.care || timeOf(now) < '07:00' || timeOf(now) >= '22:30' || free < 5) return
    key =
      gap.next && gap.minutes !== undefined && gap.minutes <= 90
        ? date + '-lesson-' + gap.next.start
        : date + '-gap-' + Math.floor(Number(timeOf(now).slice(0, 2)) / 3)
    const fact = healthFacts(s, now)[0]
    const pref = carePreferences(s, now)
    const summary = dailySummary(s, now)
    const sharedStress = s.stress.find(
      (r) => r.shared && dayKey(r.createdAt) === date && r.createdAt <= now,
    )
    const mood = summary.feedback?.answer === '有点紧张' || summary.feedback?.answer === '情绪低落'
    const support =
      p.emotionalCare && (mood || (!summary.feedback && (sharedStress || examActive(s, now))))
    const low =
      summary.feedback?.answer === '身体疲惫' ||
      summary.feedback?.answer === '眼睛累' ||
      (!summary.feedback &&
        s.preferences.morningAdviceDate === date &&
        (summary.morning?.energy ?? 5) <= 2)
    const study = s.studies.find(
      (r) =>
        r.endedAt &&
        r.endedAt <= now &&
        now - r.endedAt <= 30 * 60000 &&
        studySeconds(s, r, now) >= 40 * 60,
    )
    if (
      summary.activities.some(
        (a) =>
          a.endedAt &&
          now - a.endedAt < 10 * 60000 &&
          a.endedAt >= (summary.feedback?.recordedAt ?? 0),
      )
    )
      return
    const noMove =
      s.activities.some(
        (a) => a.status === 'confirmed' && (a.endedAt ?? a.createdAt) <= now - 3 * DAY,
      ) &&
      !s.activities.some(
        (a) => a.status === 'confirmed' && isMove(a) && (a.endedAt ?? a.createdAt) > now - 3 * DAY,
      )
    scene = support
      ? 'support'
      : low
        ? 'tired'
        : summary.feedback
          ? undefined
          : study
            ? 'study'
            : timeOf(now) < '11:00' && !summary.morning
              ? 'morning'
              : noMove
                ? 'movement'
                : undefined
    const move = summary.feedback?.answer === '想动一动' && !pref.skipWalk
    const walk = !low && !pref.skipWalk
    if (!pref.skipBreak) actions.push({ kind: 'break', title: '离屏短休', minutes: 5 })
    if (walk) actions.push({ kind: 'walk', title: '步行', minutes: Math.min(free, 10) })
    if (!actions.length && !support) return
    if ((move || (pref.walkFirst && scene !== 'study')) && actions.length > 1) actions.reverse()
    reason = fact ? fact.label + ' ' + fact.value : '现在感觉怎么样？可以留几分钟给自己。'
    basis =
      low || move
        ? (fact?.detail ?? '本人自评') + '，优先参考你今天的感受。'
        : pref.reason || '当前有可用时间，建议可随时拒绝。'
    if (scene === 'support') {
      actions.length = 0
      reason = '想说说今天的事吗？也可以安静一会儿。'
      basis = mood
        ? timeOf(summary.feedback!.recordedAt) + ' · 今天的本人自评'
        : sharedStress
          ? timeOf(sharedStress.createdAt) + ' · 你选择展示的学习压力记录'
          : '你开启了考试周关怀。'
    } else if (scene === 'morning') {
      reason = '昨晚休息得怎么样？今天精力如何？'
      basis = '今天还没有晨间自评，可以只答一项，也可以跳过。'
    } else if (scene === 'study' && study?.endedAt) {
      reason = '刚结束一段学习，想离开屏幕一会儿吗？'
      basis =
        timeOf(study.endedAt) +
        ' 结束学习计时，共 ' +
        Math.floor(studySeconds(s, study, now) / 60) +
        ' 分钟。'
    } else if (scene === 'movement') {
      reason = '这几天有散步或运动吗？'
      basis = '近三天没有已确认的运动记录，实际活动以你为准。'
    }
    if (scene && scene !== 'tired' && scene !== 'support' && pref.reason) basis += ' ' + pref.reason
    if (pref.slowed) basis += ' 连续两次推迟或关闭，关怀间隔已延长至 ' + pref.interval + ' 分钟。'
  }
  const window = active >= 0 ? Math.max(1, Math.floor((schedule[active]!.end - now) / 60000)) : free
  if (active >= 0 && actions[0]?.kind !== 'break')
    actions.push({ kind: 'break', title: '离屏短休', minutes: Math.min(5, window) })
  if (active >= 0 && actions[0]?.kind !== 'walk' && window >= 5)
    actions.push({ kind: 'walk', title: '步行', minutes: Math.min(10, window) })
  const last = p.lastPrompt
  if (last?.key === key && (last.handled || now - last.at >= 10 * 60000)) return
  if (active < 0) {
    const timing = careTiming(p, now)
    const previous = Math.max(last?.at ?? 0, timing.last?.at ?? 0)
    const requested =
      !last && p.deferUntil !== undefined && now >= p.deferUntil && now - p.deferUntil < 10 * 60000
    if (!requested && last?.key !== key && now - previous < timing.interval * 60000) return
  }
  return { reason, basis, scene, actions, key, scheduled: active >= 0 }
}
export function observations(s: Snapshot, now: number) {
  const end = dayKey(now),
    start = midnight(end) - 13 * DAY
  const studies = s.studies.filter((r) => r.startedAt >= start && r.startedAt <= now)
  const days = new Set(studies.map((r) => dayKey(r.startedAt)))
  const late = new Set(
    studies.filter((r) => timeOf(r.startedAt) >= '19:00').map((r) => dayKey(r.startedAt)),
  )
  const activities = s.activities.filter(
    (a) =>
      a.status === 'confirmed' &&
      (a.endedAt ?? a.createdAt) >= start &&
      (a.endedAt ?? a.createdAt) <= now,
  )
  const moves = activities.filter(isMove)
  const scenes = activities.filter((a) => a.place)
  const nights = Array.from({ length: 14 }, (_, i) => dailySummary(s, start + DAY * i)).map((x) =>
    x.sleep.length ? x.sleepSec : null,
  )
  function mean(values: (number | null)[]) {
    const known = values.filter((v): v is number => v !== null)
    return {
      n: known.length,
      min:
        known.length >= 3
          ? Math.round(known.reduce((sum, n) => sum + n, 0) / known.length / 60)
          : undefined,
    }
  }
  const before = mean(nights.slice(0, 7)),
    recent = mean(nights.slice(7))
  const profile = s.agent ?? defaultProfile
  const goal = goalsAt(s, now)
  const targets = activeMemories(profile, end)
    .filter((m) => m.kind === 'goal')
    .map((m) => m.text)
  if (goal && !goal.paused)
    targets.push(
      '每周运动 ' + goal.current.target + (goal.current.unit === 'count' ? ' 次' : ' 分钟'),
    )
  if (s.preferences.sleepTarget)
    targets.push('作息 ' + s.preferences.sleepTarget.bed + ' – ' + s.preferences.sleepTarget.wake)
  return {
    start: dayKey(start),
    end,
    days: days.size,
    late: late.size,
    moves,
    scenes,
    before,
    recent,
    targets,
  }
}
