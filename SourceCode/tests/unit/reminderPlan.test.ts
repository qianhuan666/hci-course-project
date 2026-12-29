import { additionalReminders, notificationTarget } from '../../src/domain/selectors/reminderPlan'
import { blankCourse, emptyTable } from '../../src/domain/timetable'
import { defaultProfile } from '../../src/domain/agent'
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

describe('系统通知队列', () => {
  const date = '2026-12-17'
  const course = {
    ...blankCourse(date),
    id: '1',
    title: '测试课程',
    room: '秘密教室',
    start: '15:00',
    end: '15:30',
  }
  const table = { ...emptyTable(date), courses: [course] }
  const schedule = {
    date,
    goal: '私密目标',
    budget: 20,
    steps: [{ kind: 'walk' as const, title: '散步', minutes: 20 }],
    times: ['14:30'],
    done: [],
    foregroundReminder: true,
  }
  function events() {
    const { ctx, plan } = setup()
    const extra = () => additionalReminders(ctx.state, 'library', ctx.clock.now())
    ctx.send({ type: 'timetable', table })
    ctx.send({ type: 'healthPlan', plan: schedule })
    ctx.send({ type: 'agentProfile', profile: { ...defaultProfile, mode: 'agent', care: true } })
    ctx.send({ type: 'preferences', patch: { closeTime: '22:00' } })
    expect(extra()).toHaveLength(0)
    ctx.send({
      type: 'preferences',
      patch: {
        napAlarm: true,
        courseNotifications: true,
        planNotifications: true,
        bedNotifications: true,
        careNotifications: true,
      },
    })
    return { ctx, extra, plan }
  }
  it('按预留时间出发，七天睡前通知，桥接参数不含私密内容', () => {
    const { ctx, extra } = events()
    expect(extra().filter((x) => x.kind === 'bed')).toHaveLength(7)
    expect(
      extra()
        .slice(0, 4)
        .map((x) => [x.kind, x.due]),
    ).toEqual([
      ['plan', at('14:30')],
      ['course', at('14:50')],
      ['care', at('16:00')],
      ['bed', at('22:00')],
    ])
    expect(JSON.stringify(extra())).not.toMatch(/测试课程|秘密教室|私密目标|散步/)
    expect(notificationTarget(ctx.state, 'course', 'course-' + at('15:00'), at('14:51'))).toBe(
      '/today/schedule',
    )
    ctx.send({ type: 'timetable', table: { ...table, courses: [{ ...course, skip: [date] }] } })
    expect(extra().some((x) => x.kind === 'course')).toBe(false)
    expect(
      notificationTarget(ctx.state, 'course', 'course-' + at('15:00'), at('14:51')),
    ).toBeUndefined()
  })
  it('更新排期、暂停、完成或关闭提醒均移除旧通知', () => {
    const { ctx, extra } = events()
    ctx.send({ type: 'healthPlan', plan: { ...schedule, times: ['14:20'] } })
    expect(extra()[0]).toMatchObject({ kind: 'plan', due: at('14:20') })
    ctx.send({ type: 'agentProfile', profile: { ...ctx.state.agent!, deferUntil: at('14:25') } })
    expect(extra()[0]).toMatchObject({ kind: 'plan', due: at('14:25') })
    expect(notificationTarget(ctx.state, 'plan', 'plan-' + at('14:20'), at('14:25'))).toBe(
      '/today/schedule',
    )
    ctx.send({ type: 'healthPlan', plan: { ...schedule, done: [0] } })
    expect(extra().some((x) => x.kind === 'plan')).toBe(false)
    ctx.send({ type: 'preferences', patch: { quietPlaces: ['library'] } })
    expect(extra().every((x) => x.silent)).toBe(true)
    ctx.send({ type: 'preferences', patch: { courseNotifications: false, closeTime: undefined } })
    expect(extra()).toEqual([])
  })
  it('午休和后续日程、课表、睡前同时保留，提前收尾取消当晚提醒', () => {
    const { ctx, extra, plan } = events()
    ctx.send(nap)
    expect(plan()?.kind).toBe('nap')
    expect(
      extra()
        .slice(0, 3)
        .map((x) => x.kind),
    ).toEqual(['plan', 'course', 'bed'])
    ctx.send({ type: 'discardActivity', activityId: ctx.state.activities[0]!.id })
    ctx.send({ type: 'closeDay', note: '', quietUntil: at('23:00') })
    expect(extra().every((x) => x.due > at('23:00'))).toBe(true)
  })
  it('关怀遵循延后、今天别提醒和过期时间', () => {
    const { ctx, extra } = events()
    ctx.send({ type: 'agentProfile', profile: { ...ctx.state.agent!, deferUntil: at('15:40') } })
    expect(
      extra()
        .filter((x) => x.kind === 'care')
        .map((x) => x.due),
    ).toEqual([at('15:40')])
    expect(notificationTarget(ctx.state, 'care', 'care-' + at('15:40'), at('15:42'))).toBe('/agent')
    expect(
      notificationTarget(ctx.state, 'care', 'care-' + at('15:40'), at('16:00')),
    ).toBeUndefined()
    ctx.send({ type: 'agentProfile', profile: { ...ctx.state.agent!, dismissed: date } })
    expect(extra().some((x) => x.kind === 'care' || x.kind === 'plan')).toBe(false)
  })
  it('运动暂停后同步撤回两个计时，提前折返后只保留结束提醒', () => {
    const { ctx, plan } = setup()
    const extra = () => additionalReminders(ctx.state, undefined, ctx.clock.now())
    ctx.send({ type: 'preferences', patch: { activityNotifications: true } })
    ctx.send({
      type: 'startActivity',
      kind: 'walk',
      plannedSec: 600,
      route: {
        stops: ['教学楼', '桥', '湖边'],
        minutes: 5,
        checkedOn: '2026-12-16',
        roundTrip: true,
      },
    })
    const activityId = ctx.state.activities[0]!.id
    expect(plan()).toMatchObject({ kind: 'activity', due: at('14:10') })
    expect(extra()[0]).toMatchObject({ kind: 'turn', due: at('14:05') })
    ctx.set('14:02')
    ctx.send({ type: 'pauseActivity', activityId })
    expect(extra()).toEqual([])
    expect(plan()).toBeNull()
    ctx.set('14:03')
    ctx.send({ type: 'resumeActivity', activityId })
    expect(extra()[0]?.due).toBe(at('14:06'))
    ctx.send({ type: 'turnBack', activityId })
    expect(extra()).toEqual([])
    expect(plan()?.due).toBe(at('14:11'))
  })
})
