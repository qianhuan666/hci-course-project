import type { Place, Snapshot } from '../model'
import type { Routine } from '../studio'
import type { WeatherSnapshot } from '../weather'
import { weatherDescription } from '../weather'
import { available } from '../timetable'
import { campusTime, dayKey } from '../time'
import { currentStudy, dailySummary, prefersQuiet, studySeconds } from './index'

type Suggestion = { routine: Routine; reason: string; offerRest?: boolean }
export function moveAdvice(
  state: Snapshot,
  now: number,
  place?: Place,
  limit?: number,
  weather?: WeatherSnapshot,
  games = false,
): Suggestion | undefined {
  const gap = state.timetable ? available(state.timetable, now, limit).minutes : limit
  if (gap === 0 || (state.windDowns[0]?.quietUntil ?? 0) > now) return
  const day = dailySummary(state, now)
  const tired = day.feedback?.answer === '身体疲惫' || day.feedback?.answer === '眼睛累'
  const sleepy =
    state.preferences.morningAdviceDate === dayKey(now) && (day.morning?.energy ?? 5) <= 2
  if (tired || sleepy)
    return { routine: 'bend', reason: '今天有点累？也可以先休息。', offerRest: true }
  if (gap !== undefined && gap <= 3)
    return { routine: 'alternate', reason: '只有 ' + gap + ' 分钟，原地动一动。' }
  if (place === 'library' || prefersQuiet(state, place, now))
    return { routine: 'lift', reason: '坐着就能练，适合安静场合。' }
  const study =
    currentStudy(state) ??
    state.studies.find((s) => s.endedAt && s.endedAt <= now && now - s.endedAt <= 30 * 60000)
  if (study && studySeconds(state, study, now) >= 25 * 60)
    return { routine: 'stretch', reason: '刚学了好一会儿，换个姿势吧。' }
  if (games) return { routine: 'leaves', reason: '左右抬手，试着接住树叶。' }
  const age = weather ? now - campusTime(weather.time.slice(0, 16)) : Infinity
  if (
    weather &&
    age >= 0 &&
    age <= 2 * 3600000 &&
    (weather.precipitation > 0 || weather.code >= 51 || [45, 48].includes(weather.code))
  )
    return {
      routine: 'march',
      reason: '校园天气为' + weatherDescription(weather.code) + '，可以在室内练。',
    }
  if (place === 'dorm') return { routine: 'leaves', reason: '宿舍空间有限，坐着也能玩。' }
  if (day.movement.length) return { routine: 'bend', reason: '今天已有运动记录，轻松伸展。' }
  return { routine: 'lift', reason: '从一个坐着就能做的动作开始。' }
}
