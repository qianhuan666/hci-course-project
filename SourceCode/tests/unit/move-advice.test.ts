import { it, expect } from 'vitest'
import { moveAdvice } from '../../src/domain/selectors/moveAdvice'
import { practiceDates } from '../../src/domain/selectors/coachGrowth'
import { at, scenario, start } from '../fixtures/scenario'
it('推荐只使用近期天气，时间不足不安排活动，用户疲惫优先休息', () => {
  const c = scenario()
  const rain = {
    time: '2026-12-17T13:30',
    code: 61,
    precipitation: 1,
    temperature: 12,
    apparentTemperature: 12,
    windSpeed: 1,
  }
  const now = at('14:00')
  expect(moveAdvice(c.state, now, 'outdoor', 5, rain)?.routine).toBe('march')
  expect(
    moveAdvice(c.state, now, 'outdoor', 5, { ...rain, time: '2026-12-17T10:00' })?.reason,
  ).not.toContain('天气')
  expect(moveAdvice(c.state, now, 'outdoor', 0)).toBeUndefined()
  expect(moveAdvice(c.state, now, 'classroom', 2)?.routine).toBe('alternate')
  expect(moveAdvice(c.state, now, 'library', 5)?.routine).toBe('lift')
  expect(moveAdvice(c.state, now, 'dorm', 5)?.routine).toBe('leaves')
  c.send({ type: 'checkIn', phase: 'daily', answer: '身体疲惫' })
  expect(moveAdvice(c.state, now, 'library', 5)).toMatchObject({ offerRest: true, routine: 'bend' })
})
it('学习后给出伸展选项，成长按保存日期去重并随删除更新', () => {
  const c = scenario()
  c.send(start)
  c.set('14:30')
  expect(moveAdvice(c.state, at('14:30'), 'classroom', 5)?.routine).toBe('stretch')
  for (const [s, e] of [
    ['14:31', '14:32'],
    ['14:33', '14:34'],
  ] as const) {
    c.set(s)
    c.send({ type: 'startActivity', kind: 'other', campus: 'stretch', plannedSec: null })
    c.set(e)
    c.send({
      type: 'confirmActivity',
      activityId: c.state.activities[0]!.id,
      seconds: 60,
      count: null,
      source: 'timer',
      corrected: false,
    })
  }
  expect(c.state.activities).toHaveLength(2)
  expect([...practiceDates(c.state.activities)]).toEqual(['2026-12-17'])
  for (const a of c.state.activities) c.send({ type: 'deleteRecord', kind: 'activity', id: a.id })
  expect(practiceDates(c.state.activities).size).toBe(0)
})
