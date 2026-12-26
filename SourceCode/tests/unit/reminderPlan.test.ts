import { describe, expect, it } from 'vitest'
import { at, scenario, start } from '../fixtures/scenario'
import { reminderPlan } from '../../src/domain/selectors/reminderPlan'
import { currentReminder } from '../../src/domain/selectors'

function setup() {
  const ctx = scenario()
  const plan = () => reminderPlan(ctx.state, 'library', ctx.clock.now())
  return { ctx, plan }
}
const enable = { type: 'preferences', patch: { studyNotifications: true, napAlarm: true } } as const
const nap = { type: 'startActivity', kind: 'nap', plannedSec: 1200, chime: true } as const

describe('安卓系统提醒', () => {
  it('旧版偏好不发通知，暂停、继续和结束学习时跟随学习计划', () => {
    const { ctx, plan } = setup()
    ctx.send(start)
    const studyId = ctx.state.studies[0]!.id
    expect(plan()).toBeNull()
    ctx.send(enable)
    expect(plan()).toEqual({ kind: 'study', session: studyId, due: at('14:50'), silent: false })
    ctx.set('14:10')
    ctx.send({ type: 'pauseStudy', studyId })
    expect(plan()).toBeNull()
    ctx.set('14:13')
    ctx.send({ type: 'resumeStudy', studyId })
    expect(plan()?.due).toBe(at('15:03'))
    ctx.send({ type: 'endStudy', studyId })
    expect(plan()).toBeNull()
  })
  it('切后台沿用原时间，稍后再提醒只推迟五分钟，静音撤销', () => {
    const { ctx, plan } = setup()
    ctx.send(enable)
    ctx.send(start)
    ctx.set('14:40')
    ctx.send({ type: 'visibility', hidden: true })
    expect(plan()?.due).toBe(at('14:50'))
    ctx.set('14:51')
    ctx.send({ type: 'visibility', hidden: false })
    expect(plan()).toBeNull()
    ctx.send({
      type: 'respondReminder',
      reminderId: currentReminder(ctx.state)!.id,
      choice: 'later',
    })
    expect(plan()?.due).toBe(at('14:56'))
    ctx.set('14:56')
    ctx.send({
      type: 'respondReminder',
      reminderId: currentReminder(ctx.state)!.id,
      choice: 'mute',
    })
    expect(plan()).toBeNull()
  })
  it('午休替换学习提醒，暂停扣除用时，延长、关闭、放弃均重算', () => {
    const { ctx, plan } = setup()
    ctx.send(enable)
    ctx.send(start)
    ctx.set('14:05')
    ctx.send(nap)
    const activityId = ctx.state.activities[0]!.id
    expect(plan()).toEqual({ kind: 'nap', session: activityId, due: at('14:25'), silent: false })
    ctx.set('14:10')
    ctx.send({ type: 'pauseActivity', activityId })
    expect(plan()).toBeNull()
    ctx.set('14:11')
    ctx.send({ type: 'resumeActivity', activityId })
    expect(plan()?.due).toBe(at('14:26'))
    ctx.set('14:27')
    expect(plan()).toBeNull()
    ctx.send({ type: 'extendNap', activityId })
    expect(plan()?.due).toBe(at('14:32'))
    ctx.send({ type: 'preferences', patch: { napAlarm: false } })
    expect(plan()).toBeNull()
    ctx.send(enable)
    ctx.send({ type: 'discardActivity', activityId })
    expect(plan()).toBeNull()
  })
  it('固定结束时间不随切换页面漂移，安静地点只发无声通知', () => {
    const { ctx, plan } = setup()
    ctx.send({ ...nap, deadline: at('14:31') })
    expect(plan()).toBeNull()
    ctx.send({ type: 'preferences', patch: { napAlarm: true, quietPlaces: ['library'] } })
    ctx.set('14:12')
    expect(plan()).toMatchObject({ kind: 'nap', due: at('14:31'), silent: true })
    ctx.set('14:31')
    expect(plan()).toBeNull()
  })
  it('无声短休跟随学习提醒开关，独立于午休闹钟', () => {
    const { ctx, plan } = setup()
    ctx.send({ type: 'preferences', patch: { napAlarm: true } })
    ctx.send({ type: 'startActivity', kind: 'break', plannedSec: 300, chime: false })
    expect(plan()).toBeNull()
    ctx.send(enable)
    expect(plan()).toMatchObject({ kind: 'break', due: at('14:05'), silent: true })
  })
  it('夜间静音拦截学习提醒', () => {
    const { ctx, plan } = setup()
    ctx.send(enable)
    ctx.send({ type: 'closeDay', note: '', quietUntil: at('16:00') })
    ctx.send(start)
    expect(currentReminder(ctx.state)).toBeDefined()
    expect(plan()).toBeNull()
  })
})
