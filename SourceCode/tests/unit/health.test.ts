import {
  carePriority,
  contextualAdvice,
  healthFacts,
  studyOffer,
} from '../../src/domain/selectors/health'
import { it, expect } from 'vitest'
import { scenario, at, start, libraryReturn } from '../fixtures/scenario'
import { currentReminder, dailySummary } from '../../src/domain/selectors'
import { usageDay } from '../../src/domain/selectors/usage'
import { snapshotSchema } from '../../src/domain/model'
import { weeklyMovement } from '../../src/domain/selectors/progress'
import { localCards } from '../../src/features/ai/summary'

type Context = ReturnType<typeof scenario>
function walked(c: Context) {
  c.send({ type: 'respondReminder', choice: 'walked', reminderId: currentReminder(c.state)!.id })
  const breakId = c.state.breaks[0]!.id
  c.send({ type: 'backfillWalk', breakId, seconds: 180 })
  return breakId
}
function walk(c: Context) {
  c.send({ type: 'startActivity', kind: 'walk', plannedSec: null })
  return c.state.activities[0]!.id
}
function save(c: Context, activityId: string, seconds: number) {
  c.send({
    type: 'confirmActivity',
    activityId,
    seconds,
    count: null,
    corrected: false,
    source: 'timer',
  })
}

it('Q1 撤销并重载后可以重选原来的离开区间', () => {
  const c = libraryReturn()
  const original = currentReminder(c.state)
  const breakId = walked(c)
  c.send({ type: 'undoBreak', breakId })
  expect(currentReminder(snapshotSchema.parse(c.state))).toEqual(original)
  walked(c)
  expect(c.state.activities).toHaveLength(1)
})
it('Q2 睡眠新增和修改不能覆盖实际计时，暂停和首尾相接时可保存', () => {
  const c = scenario()
  c.send(start)
  const studyId = c.state.studies[0]!.id
  c.set('14:45')
  c.send({ type: 'pauseStudy', studyId })
  c.set('15:00')
  c.send({ type: 'resumeStudy', studyId })
  c.set('15:30')
  c.send({ type: 'endStudy', studyId })
  const conflict = { type: 'saveSleep', asleepAt: at('14:05'), awakeAt: at('14:35') } as const
  c.send(conflict)
  expect(c.state.sleep).toHaveLength(0)
  c.send({ type: 'saveSleep', asleepAt: at('14:45'), awakeAt: at('15:00') })
  expect(c.state.sleep).toHaveLength(1)
  c.send({ ...conflict, recordId: c.state.sleep[0]!.id })
  expect(c.state.sleep[0]!.asleepAt).toBe(at('14:45'))
})
it('Q3 跨日保存不挪动结束日，等待时段可另行补记', () => {
  const c = scenario()
  c.set('23:50')
  const activityId = walk(c)
  c.set('23:56')
  c.send({ type: 'pauseActivity', activityId })
  c.set('2026-12-18T00:02')
  save(c, activityId, 360)
  expect(dailySummary(c.state, at('23:59')).moveSec).toBe(360)
  expect(dailySummary(c.state, c.clock.now()).moveSec).toBe(0)
  c.send({ type: 'logWalk', start: at('23:57'), end: at('23:59') })
  expect(c.state.activities).toHaveLength(2)
})
it('Q4 延迟确认用离开区间结束日统计，足迹、间歇和查询一致', () => {
  const c = scenario()
  c.set('23:00')
  c.send(start)
  c.set('23:47')
  c.send({ type: 'visibility', hidden: true })
  c.set('23:52')
  c.send({ type: 'visibility', hidden: false })
  c.set('2026-12-18T00:01')
  walked(c)
  const now = c.clock.now(),
    end = at('23:59')
  expect(usageDay(c.state, '2026-12-17', now).learning).toBe(3420)
  expect(dailySummary(c.state, end)).toMatchObject({ moveSec: 180, breakCount: 1 })
  expect(dailySummary(c.state, now)).toMatchObject({ moveSec: 0, breakCount: 0 })
  expect(localCards(c.state, { end, length: 1 }, now)[0]!.rows.map((r) => r.value)).toEqual([
    '00:57:00',
    '1 次',
    '00:03:00',
    null,
  ])
})
it('Q5 同一间歇内多项活动共享上限，拒绝越界更正', () => {
  const c = scenario()
  c.send(start)
  c.set('14:10')
  const activityId = walk(c)
  c.set('14:20')
  save(c, activityId, 600)
  const second = walk(c)
  c.set('14:23')
  save(c, second, 180)
  c.set('14:25')
  c.send({ type: 'resumeStudy', studyId: c.state.studies[0]!.id })
  for (const seconds of [7200, 721]) c.send({ type: 'editActivity', activityId, seconds })
  expect(weeklyMovement(c.state, c.clock.now()).seconds).toBe(780)
  c.send({ type: 'editActivity', activityId, seconds: 720 })
  expect(weeklyMovement(c.state, c.clock.now()).seconds).toBe(900)
})

const date = '2026-12-17'
function facts(c: Context) {
  const now = c.clock.now()
  return healthFacts(c.state, dailySummary(c.state, now), now)
}
it('概览区分缺失、个人目标差额、净学习和本段连续时长', () => {
  const c = scenario()
  expect(facts(c)).toMatchObject({
    learning: undefined,
    sleep: undefined,
    movement: '未设置周目标',
  })
  c.send({ type: 'setGoal', goal: { unit: 'minutes', target: 10 }, nextWeek: false })
  expect(facts(c).movement).toContain('本周未记录')
  c.send({ type: 'logWalk', start: at('12:00'), end: at('12:05') + 30000 })
  expect(facts(c).movement).toContain('55%')
  c.send({ type: 'saveSleep', asleepAt: at('00:00'), awakeAt: at('07:12') })
  expect(facts(c).sleep).toBeUndefined()
  c.send({ type: 'preferences', patch: { sleepTarget: { bed: '23:00', wake: '07:00' } } })
  expect(facts(c).sleep).toBe('比个人目标少 48 分钟')
  expect(studyOffer(c.state, c.clock.now())).toBeUndefined()
  c.send(start)
  c.set('14:30')
  expect(facts(c).continuous).toBe(30)
  const studyId = c.state.studies[0]!.id
  c.send({ type: 'pauseStudy', studyId })
  c.set('14:40')
  c.send({ type: 'resumeStudy', studyId })
  c.set('14:45')
  expect(facts(c)).toMatchObject({ learning: 2100, continuous: 5 })
})
it('仅授权当天可建议缩短首次间隔，关闭推荐或清除精力即撤回', () => {
  const c = scenario()
  const offer = () => studyOffer(c.state, c.clock.now())
  const allow = () =>
    c.send({ type: 'preferences', patch: { showHomeAdvice: true, morningAdviceDate: date } })
  c.send({ type: 'preferences', patch: { showHomeAdvice: true } })
  c.send({ type: 'morning', date, field: 'energy', score: 2 })
  expect(offer()).toBeUndefined()
  allow()
  expect(offer()).toEqual({ minutes: 25, original: 50 })
  c.send({ type: 'preferences', patch: { showHomeAdvice: false } })
  expect(c.state.preferences.morningAdviceDate).toBeUndefined()
  allow()
  c.send({ type: 'morning', date, field: 'energy', score: null })
  expect(c.state.preferences.morningAdviceDate).toBeUndefined()
  c.send({ type: 'morning', date, field: 'energy', score: 1 })
  allow()
  c.set('2026-12-18T09:00')
  c.send({ type: 'morning', date: '2026-12-18', field: 'energy', score: 2 })
  expect(offer()).toBeUndefined()
})
it('首次提醒只调整一次，连续延后可辨认，过程中的活动优先', () => {
  const c = scenario()
  const priority = () => carePriority(c.state, c.clock.now())
  c.send({ ...start, firstOnly: true, intervalSec: 1500 })
  const respond = (choice: 'later' | 'skip' | 'mute') =>
    c.send({ type: 'respondReminder', reminderId: currentReminder(c.state)!.id, choice })
  expect(currentReminder(c.state)?.dueAt).toBe(at('14:25'))
  expect(priority()).toBe('running')
  c.set('14:25')
  expect(priority()).toBe('study')
  respond('later')
  c.set('14:30')
  respond('later')
  c.set('14:35')
  expect(currentReminder(c.state)?.postponements).toBe(2)
  respond('skip')
  expect(currentReminder(c.state)?.dueAt).toBe(at('15:25'))
  expect(currentReminder(c.state)?.postponements).toBeUndefined()
  c.set('15:25')
  respond('mute')
  expect(priority()).toBe('quiet')
  walk(c)
  expect(priority()).toBe('activity')
})
it('建议取决于可用时间、场地、新鲜天气、明确自评和个人收尾时间', () => {
  const c = scenario()
  const rain = {
    time: date + 'T14:00',
    temperature: 10,
    apparentTemperature: 8,
    code: 61,
    precipitation: 1,
    windSpeed: 9,
  }
  const advice = (weather?: typeof rain, minutes = 5, place: 'outdoor' | 'dorm' = 'outdoor') => {
    const now = c.clock.now()
    return contextualAdvice(c.state, now, place, minutes, dailySummary(c.state, now), weather)
  }
  expect(advice().first).toBe('walk')
  expect(advice(rain).first).toBe('other')
  expect(advice({ ...rain, time: date + 'T08:00' }).first).toBe('walk')
  expect(advice(undefined, 2).first).toBe('break')
  expect(advice(undefined, 5, 'dorm').first).toBe('other')
  c.send({ type: 'checkIn', phase: 'daily', answer: '眼睛累' })
  expect(advice(rain).first).toBe('break')
  c.send({ type: 'preferences', patch: { closeTime: '22:30' } })
  c.set('22:20')
  expect(advice().first).toBe('night')
  c.set('22:30')
  expect(carePriority(c.state, c.clock.now())).toBe('night')
})
