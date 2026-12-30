import { describe, expect, it } from 'vitest'
import { scenario, at } from '../fixtures/scenario'
import { carePreferences, recordCare, careTiming } from '../../src/domain/carePreferences'
import { profileSchema } from '../../src/domain/agent'
import { careOffer } from '../../src/domain/guidance'
import { DAY } from '../../src/domain/timetable'
import { additionalReminders } from '../../src/domain/selectors/reminderPlan'
import { defaults } from '../../src/domain/dayPlanner'

function setup() {
  const ctx = scenario()
  ctx.send({ type: 'agentProfile', profile: profileSchema.parse({ care: true, adaptCare: true }) })
  function walk(start: string, end: string, answer: string) {
    ctx.set(start)
    ctx.send({ type: 'startActivity', kind: 'walk', plannedSec: 300 })
    const activityId = ctx.state.activities[0]!.id
    ctx.set(end)
    ctx.send({
      type: 'confirmActivity',
      activityId,
      seconds: 300,
      count: null,
      corrected: false,
      source: 'timer',
    })
    ctx.send({ type: 'checkIn', phase: 'after', activityId, answer })
    return activityId
  }
  return { ctx, walk }
}
describe('本机关怀个性化', () => {
  it('一次感受不改变顺序，两次同向反馈可调整，过期、修改和停止授权即时生效', () => {
    const { ctx, walk } = setup()
    walk('14:00', '14:05', '舒服些了')
    const first = () => careOffer(ctx.state, at('15:00'))?.actions[0]?.kind
    expect(first()).toBe('break')
    const activityId = walk('14:10', '14:15', '舒服些了')
    expect(first()).toBe('walk')
    expect(careOffer(ctx.state, at('15:00'))?.basis).toContain('2 次步行')
    expect(carePreferences(ctx.state, at('15:00') + 7 * DAY).rows).toEqual([])
    ctx.send({ type: 'agentProfile', profile: { ...ctx.state.agent!, memoryOn: false } })
    expect(first()).toBe('break')
    expect(carePreferences(ctx.state, at('15:00')).rows).toEqual([])
    ctx.send({ type: 'agentProfile', profile: { ...ctx.state.agent!, memoryOn: true } })
    ctx.send({ type: 'checkIn', activityId, phase: 'after', answer: '更累了' })
    expect(first()).toBe('break')
    ctx.send({ type: 'checkIn', activityId, phase: 'after', answer: null })
    expect(carePreferences(ctx.state, at('15:00')).rows[0]?.total).toBe(1)
  })
  it('同类活动反复反馈更累时避开该建议，保留手动操作', () => {
    const { ctx, walk } = setup()
    walk('14:00', '14:05', '更累了')
    walk('14:10', '14:15', '更累了')
    expect(careOffer(ctx.state, at('15:00'))?.actions.map((a) => a.kind)).toEqual(['break'])
    expect(ctx.state.activities).toHaveLength(2)
  })
  it('今天明确表示疲惫优先于偏好，暂停、删除记忆后停止引用', () => {
    const { ctx } = setup()
    const p = profileSchema.parse({
      care: true,
      adaptCare: true,
      memories: [
        {
          id: '1',
          text: '喜欢散步',
          kind: 'movement',
          enabled: true,
          confirmedAt: at('14:00'),
          source: 'manual',
        },
      ],
    })
    ctx.send({ type: 'agentProfile', profile: p })
    expect(careOffer(ctx.state, at('15:00'))?.actions[0]?.kind).toBe('walk')
    ctx.send({ type: 'checkIn', phase: 'daily', answer: '身体疲惫' })
    expect(careOffer(ctx.state, at('15:00'))?.actions.map((a) => a.kind)).toEqual(['break'])
    expect(defaults(ctx.state, at('15:00')).study).toBe(20)
    for (const patch of [{ memories: [] }, { memoryOn: false }, { adaptCare: false }]) {
      ctx.send({ type: 'agentProfile', profile: { ...p, ...patch } })
      expect(carePreferences(ctx.state, at('15:00')).reason).toBe('')
    }
  })
  it('连续两次推迟或关闭只降低主动关怀频率，明确约定的十分钟后仍提醒，接受后恢复', () => {
    const { ctx } = setup()
    let p = ctx.state.agent!
    expect(recordCare({ ...p, adaptCare: false }, 'later', at('14:00'))).toEqual({})
    for (const t of ['14:00', '14:15']) p = { ...p, ...recordCare(p, 'later', at(t)) }
    expect(careTiming(p, at('15:30')).interval).toBe(120)
    ctx.send({
      type: 'preferences',
      patch: { careNotifications: true, bedNotifications: true, closeTime: '16:00' },
    })
    ctx.send({ type: 'agentProfile', profile: p })
    expect(careOffer(ctx.state, at('15:30'))).toBeUndefined()
    expect(additionalReminders(ctx.state, undefined, at('15:30'))[0]?.kind).toBe('bed')
    ctx.send({ type: 'agentProfile', profile: { ...p, deferUntil: at('14:25') } })
    expect(careOffer(ctx.state, at('14:25'))).toBeDefined()
    expect(
      careTiming({ ...p, ...recordCare(p, 'accept', at('14:25')) }, at('14:30')).interval,
    ).toBe(60)
    expect(careTiming(p, at('14:30') + 7 * DAY).interval).toBe(60)
  })
})

it('情绪关怀单独授权，只提供本机选择，不生成系统提醒', () => {
  const ctx = scenario()
  ctx.send({ type: 'preferences', patch: { careNotifications: true } })
  ctx.send({ type: 'checkIn', phase: 'daily', answer: '有点紧张' })
  for (const emotionalCare of [false, true, false]) {
    ctx.send({ type: 'agentProfile', profile: profileSchema.parse({ care: true, emotionalCare }) })
    const offer = careOffer(ctx.state, at('15:00'))
    expect(offer?.scene === 'support').toBe(emotionalCare)
    expect(offer?.actions.length === 0).toBe(emotionalCare)
    expect(
      additionalReminders(ctx.state, undefined, at('15:00')).some((x) => x.kind === 'care'),
    ).toBe(!emotionalCare)
  }
})
it('独立呼吸练习只确认一次，不产生学习间歇', () => {
  const ctx = scenario()
  for (let i = 0; i < 2; i++)
    ctx.send({
      type: 'confirmBreathing',
      spans: [{ start: at('14:00') - 35000, end: at('14:00') }],
    })
  expect(ctx.state.activities).toHaveLength(1)
  expect(ctx.state.breaks).toHaveLength(0)
  expect(ctx.state.checkIns).toHaveLength(0)
})
