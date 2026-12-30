import { examActive, recentFit } from '../wellbeing'
import type { Snapshot, Place } from '../model'
import type { WeatherSnapshot } from '../weather'
import { weatherDescription } from '../weather'
import { campusTime, dayKey, timeOf } from '../time'
import {
  currentStudy,
  currentActivity,
  currentReminder,
  selectAvatarView,
  windDownDue,
  dailySummary,
  isMove,
  prefersQuiet,
  pendingSwitch,
} from './index'
import { goalsAt, weeklyMovement, dayMs } from './progress'
import { usageDay } from './usage'

export type Day = ReturnType<typeof dailySummary>
export function carePriority(state: Snapshot, now: number) {
  const view = selectAvatarView(state, now)
  if (currentActivity(state)) return 'activity'
  if (view.muted) return 'quiet'
  const reminder = currentReminder(state)
  if (state.runtime.activeRef?.kind === 'study' && view.reminder !== 'none') return 'study'
  if (windDownDue(state, now)) return 'night'
  if (currentStudy(state)) return reminder?.state === 'muted' ? 'quiet' : 'running'
  return 'available'
}
export function sleepDifference(state: Snapshot, day: Day, now: number) {
  const target = state.preferences.sleepTarget
  if (!target || !day.sleep.length) return
  const at = (time: string) => campusTime(dayKey(now) + 'T' + time)
  const planned = (at(target.wake) - at(target.bed) + dayMs) % dayMs
  if (planned) return Math.round((day.sleepSec - planned / 1000) / 60)
}
export function healthFacts(state: Snapshot, day: Day, now: number) {
  const usage = usageDay(state, dayKey(now), now)
  const study = currentStudy(state)
  const last = study?.runningSpans.at(-1)
  const running = last?.end === null && state.runtime.activeRef?.kind === 'study'
  const lastBreak = running
    ? state.breaks.find(
        (b) =>
          b.studyId === study?.id &&
          b.confirmedAt !== null &&
          b.windowEnd &&
          b.windowEnd > last.start,
      )
    : undefined
  const since = running ? (lastBreak?.windowEnd ?? last.start) : undefined
  const goal = goalsAt(state, now)
  const week = weeklyMovement(state, now)
  const unit = goal?.current.unit
  const value = unit === 'count' ? week.count : week.seconds / 60
  const difference = sleepDifference(state, day, now)
  return {
    learning: usage.items.some((i) => i.kind === 'study' || i.kind === 'reading')
      ? usage.learning
      : undefined,
    continuous: since === undefined ? undefined : Math.max(0, Math.floor((now - since) / 60000)),
    movement: goal
      ? goal.paused
        ? '本周目标暂停中'
        : week.rows.length === 0
          ? '本周未记录 · 目标 ' + goal.current.target + (unit === 'count' ? ' 次' : ' 分钟')
          : unit === 'minutes' && week.rows.every((a) => a.actualSec === null)
            ? '本周时长待补'
            : '本周 ' +
              Number(value.toFixed(1)) +
              ' / ' +
              goal.current.target +
              (unit === 'count' ? ' 次' : ' 分钟') +
              ' · ' +
              Math.min(100, Math.floor((value * 100) / goal.current.target)) +
              '%'
      : '未设置周目标',
    sleep:
      difference === undefined
        ? undefined
        : difference === 0
          ? '与个人目标一致'
          : '比个人目标' + (difference > 0 ? '多 ' : '少 ') + Math.abs(difference) + ' 分钟',
  }
}

export function studyOffer(state: Snapshot, now: number) {
  const date = dayKey(now)
  if (
    (!state.preferences.adaptiveStudy && !state.preferences.showHomeAdvice) ||
    carePriority(state, now) !== 'available' ||
    state.preferences.intervalSec <= 1500
  )
    return
  const day = dailySummary(state, now)
  const original = state.preferences.intervalSec / 60
  if (
    state.preferences.showHomeAdvice &&
    state.preferences.morningAdviceDate === date &&
    day.morning?.energy &&
    day.morning.energy <= 2 &&
    !state.studies.some((s) => dayKey(s.startedAt) === date)
  )
    return { minutes: 25, original }
  if (!state.preferences.adaptiveStudy) return
  const limit = Math.min(45, Math.floor(original))
  const fatigue = day.feedback?.answer
  if (fatigue === '眼睛累' || fatigue === '身体疲惫' || fatigue === '有点紧张')
    return { minutes: 25, original, reason: '今天你选择了「' + fatigue + '」' }
  if (examActive(state, now)) return { minutes: 25, original, reason: '考试周关怀已开启' }
  const last = state.studies.find((t) => t.endedAt && now - t.endedAt < 7 * dayMs)
  if (
    last &&
    state.reminders.some((r) => r.studyId === last.id && (r.postponements ?? 0) >= 2) &&
    original < 170
  )
    return { minutes: Math.floor(original) + 5, original, reason: '上次学习连续延后了两次提醒' }
  if (
    last &&
    state.checkIns.some((c) => c.studyId === last.id && c.phase === 'study' && c.tags.length) &&
    limit > 25
  )
    return { minutes: Math.max(25, limit - 5), original, reason: '上次学习记录了疲劳' }
}

export function contextualAdvice(
  state: Snapshot,
  now: number,
  place: Place | undefined,
  minutes: number | undefined,
  day: Day,
  weather?: WeatherSnapshot,
) {
  const answer = day.feedback?.answer
  const hour = Number(timeOf(now).slice(0, 2))
  const quiet = prefersQuiet(state, place, now)
  const next = pendingSwitch(state, place, now)
  const age = weather ? now - campusTime(weather.time.slice(0, 16)) : Infinity
  const wet =
    weather &&
    age >= 0 &&
    age <= 2 * 3600000 &&
    (weather.precipitation > 0 || weather.code >= 51 || weather.code === 45 || weather.code === 48)
  const indoor = wet || quiet || place === 'dorm'
  const movement = indoor ? 'other' : 'walk'
  const weatherReason = wet
    ? '校园天气为' + weatherDescription(weather.code) + '，先看看室内活动。'
    : ''
  const optedIn = state.preferences.morningAdviceDate === dayKey(now)
  const energy = optedIn ? day.morning?.energy : undefined
  const diff = sleepDifference(state, day, now)
  const recent = day.activities.find(
    (a) =>
      a.endedAt !== null &&
      a.endedAt > now - 10 * 60000 &&
      a.endedAt >= (day.feedback?.recordedAt ?? 0),
  )
  const recentMovement = state.activities.some(
    (a) => a.status === 'confirmed' && isMove(a) && (a.endedAt ?? a.createdAt) > now - 3 * dayMs,
  )
  const missing =
    !recentMovement &&
    state.activities.some(
      (a) => a.status === 'confirmed' && (a.endedAt ?? a.createdAt) <= now - 3 * dayMs,
    )
  const close = state.preferences.closeTime
  const untilClose = close ? campusTime(dayKey(now) + 'T' + close) - now : Infinity
  const closed = state.windDowns.some((w) => dayKey(w.closedAt) === dayKey(now))
  const tense =
    answer === '有点紧张' ||
    answer === '情绪低落' ||
    (!answer && state.stress.some((r) => r.shared && dayKey(r.createdAt) === dayKey(now)))
  const fit = recentFit(state, place, now)
  function pick() {
    if (!closed && untilClose > 0 && untilClose <= 15 * 60000)
      return {
        first: 'night',
        reason: '快到你设置的 ' + close + ' 收尾时间了，可以留一句明天的进度。',
      } as const
    if (next)
      return {
        first: next.kind,
        reason: '上次' + (next.activity.name || '活动') + '后，你选择了换一种活动。',
      }
    if (!closed && !close && (hour >= 22 || hour < 6))
      return { first: 'night', reason: '现在是夜间，可以先把进度留给明天。' } as const
    if (tense)
      return {
        first: 'break',
        reason: '根据你今天选择在首页展示的感受，可以先安静一会儿。',
      } as const
    if (answer === '眼睛累' || answer === '身体疲惫')
      return {
        first: 'break',
        reason: '你刚记录了' + answer + '，可以先放下屏幕歇一会儿。',
      } as const
    if (answer === '想动一动' || answer === '精力充沛')
      return {
        first: movement,
        reason: '你选择了「' + answer + '」，可以安排一小段活动。' + weatherReason,
      } as const
    if (energy && energy <= 2)
      return {
        first: 'break',
        reason:
          '你在晨间自评中选择了「' +
          (energy === 1 ? '很困' : '犯困') +
          '」。' +
          (diff !== undefined && diff < 0 ? '昨夜记录比个人目标少 ' + -diff + ' 分钟。' : '') +
          '要不要先歇一会儿？',
      } as const
    if (quiet || (minutes && minutes <= 3))
      return {
        first: 'break',
        reason: quiet ? '你为这个地点设置了安静活动优先。' : '时间有限，离屏短休不需要额外准备。',
      } as const
    if (fit) {
      const same = fit.value === '合适'
      const kind = same ? fit.kind : fit.kind === 'break' ? movement : 'break'
      if (!(kind === 'walk' && indoor))
        return {
          first: kind,
          reason:
            '近七天你在相同场景把' +
            { walk: '步行', break: '离屏短休', other: '自由活动' }[fit.kind] +
            '标为「' +
            fit.value +
            '」，' +
            (same ? '这次沿用。' : '这次换一种。'),
        } as const
    }
    if (wet) return { first: 'other', reason: weatherReason } as const
    if (day.movement.length && day.movement.some((a) => a.actualSec !== null))
      return { first: 'break', reason: '今天已有运动记录，可以换成离屏短休。' } as const
    return {
      first: movement,
      reason:
        place === 'dorm'
          ? '宿舍空间有限，可以试试原地活动。'
          : place === 'library'
            ? '离开座位接水时，可以轻声走到室外。'
            : '根据当前时段，建议利用空闲时间走一小段。',
    } as const
  }
  const { first, reason } = pick()
  const options = Array.from(new Set([first, 'break', movement, 'other', 'walk'] as const))
  const key = JSON.stringify([
    dayKey(now),
    place,
    minutes,
    answer,
    quiet,
    next?.check.id,
    energy,
    tense,
  ])
  return {
    first,
    options,
    key,
    reason,
    next: first === 'night' ? undefined : next,
    quiet,
    hour,
    missing,
    energy,
    tense,
    recent: !!recent && !next && first !== 'night',
  }
}
