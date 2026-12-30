import { it, expect } from 'vitest'
import { at, scenario } from '../fixtures/scenario'
import { growthReport } from '../../src/domain/selectors/growthReport'
import { DAY } from '../../src/domain/timetable'

it('按醒来日归并分段睡眠，两期各至少三晚才比较，按实际记录天数求平均', () => {
  const ctx = scenario()
  const report = () => growthReport(ctx.state, at('14:00'), 7)
  const sleep = (offset: number, hours: number, awakeAt = at('08:00') - offset * DAY) =>
    ctx.send({ type: 'saveSleep', asleepAt: awakeAt - hours * 3600000, awakeAt })
  expect(report().current.sleep.value).toBeNull()
  sleep(0, 6)
  sleep(0, 1, at('10:00'))
  sleep(1, 7)
  sleep(6, 7)
  sleep(7, 6)
  sleep(13, 6)
  sleep(14, 5)
  expect(report().current.sleep).toMatchObject({ days: 3, value: 420 })
  expect(report().previous.sleep.days).toBe(2)
  expect(report().change('sleep')).toBeNull()
  sleep(8, 6)
  expect(report().change('sleep')).toBe(60)
  ctx.send({
    type: 'deleteRecord',
    kind: 'sleep',
    id: ctx.state.sleep.find((r) => r.awakeAt === at('08:00') - 8 * DAY)!.id,
  })
  expect(report().change('sleep')).toBeNull()
})
it('30 天边界与活动结束日对齐，修改、补填与删除原记录会重算', () => {
  const ctx = scenario()
  const report = () => growthReport(ctx.state, at('14:00'), 30)
  for (const d of [60, 59, 30, 29, 1, 0])
    ctx.send({ type: 'logWalk', start: at('10:00') - DAY * d, end: at('10:10') - DAY * d })
  expect(report().current.walk.value).toBe(3)
  expect(report().previous.walk.value).toBe(2)
  expect(report().change('walk')).toBeNull()
  const id = ctx.state.activities.find((a) => a.endedAt === at('10:10') - DAY * 29)!.id
  const feedback = (answer: string | null) =>
    ctx.send({ type: 'checkIn', phase: 'after', activityId: id, answer })
  feedback('舒服些了')
  expect(report().current.recovery[0]).toMatchObject({ answered: 1, better: 1, days: 3 })
  feedback('没变化')
  expect(report().current.recovery[0]).toMatchObject({ answered: 1, better: 0 })
  feedback(null)
  expect(report().current.recovery[0]?.answered).toBe(0)
  ctx.send({ type: 'deleteRecord', kind: 'activity', id })
  expect(report().current.walk.value).toBe(2)
})
it('跨天学习按间歇确认日期计次，同次间歇的多个动作仅计一次', () => {
  const ctx = scenario()
  const now = at('14:00')
  ctx.state.breaks.push({
    id: 'b',
    createdAt: now,
    updatedAt: now,
    revision: 1,
    studyId: 's',
    mode: 'pause',
    windowStart: now - DAY,
    windowEnd: null,
    confirmedAt: now,
    deductSec: null,
  })
  for (const id of ['a', 'b'])
    ctx.state.activities.push({
      id,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      kind: 'stretch',
      status: 'confirmed',
      breakId: 'b',
      startedAt: null,
      endedAt: now,
      runningSpans: [],
      actualSec: null,
      plannedSec: null,
      count: null,
      source: 'manual',
      corrected: false,
    })
  const result = growthReport(ctx.state, now, 7)
  expect(result.current.breaks.value).toBe(1)
  expect(result.current.breaks.rows[0]?.links).toHaveLength(2)
  expect(result.current.recovery[0]?.rows).toHaveLength(2)
})
