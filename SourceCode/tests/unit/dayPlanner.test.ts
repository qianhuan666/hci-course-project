import { describe, it, expect } from 'vitest'
import { initialState, snapshotSchema, type Snapshot } from '../../src/domain/model'
import { dayKey, campusTime } from '../../src/domain/time'
import { buildDay, checkDay, defaults, reviewDay, needsShift } from '../../src/domain/dayPlanner'
import { careOffer, observations } from '../../src/domain/guidance'
import { profileSchema } from '../../src/domain/agent'
import { interpret } from '../../src/features/ai/agentTools'
import { reducer } from '../../src/domain/reducer'

const date = '2026-12-17'
const at = (t: string) => campusTime(date + 'T' + t)
const now = at('09:00')
function fixture() {
  const s = initialState()
  s.agent = profileSchema.parse({ mode: 'agent' })
  return s
}
function study(s: Snapshot, from: string, to: string) {
  s.studies.push({
    id: 'study',
    createdAt: at(from),
    updatedAt: at(to),
    revision: 1,
    title: '学习',
    note: '',
    startedAt: at(from),
    endedAt: at(to),
    seatedSpans: [],
    runningSpans: [{ start: at(from), end: at(to) }],
  })
}
describe('当天计划与动态调整', () => {
  it('按对话指定的空闲时间预填，疲惫时缩短专注，采纳前不写入', () => {
    const s = fixture()
    const q = '今天下午有两个小时，昨晚没睡好，还要复习数据结构'
    expect(interpret(q, now)).toMatchObject({ type: 'daily', page: 'new' })
    const input = defaults(s, now, q)
    expect(input).toMatchObject({
      start: '13:00',
      until: '15:00',
      study: 20,
      rest: 10,
      goal: '复习数据结构',
    })
    expect(buildDay(s, now, input, false).preview).toBeDefined()
    const short = defaults(s, now, '我只有15分钟，帮我安排学习')
    expect(short.study + short.rest + short.movement).toBe(15)
    expect(buildDay(s, now, short, false).preview).toBeDefined()
    expect(s.healthPlan).toBeUndefined()
  })
  it('分散两轮、午休和步行，按可用时段生成，采纳前复核', () => {
    const s = fixture()
    const d = buildDay(s, now, defaults(s, now, '帮我安排全天，午休'), false).preview!
    expect(d.plan.steps).toHaveLength(6)
    expect(d.plan.times![0]).toBe('09:05')
    expect(d.plan.times![2]).toBe('12:00')
    expect(checkDay(s, now, d)).toBeUndefined()
    expect(s.healthPlan).toBeUndefined()
    expect(checkDay(s, at('23:58') + 180000, d)).toContain('跨日')
  })
  it('缺少空档时保留原计划，过期或越限的输入没有执行路径', () => {
    const s = fixture()
    const opts = defaults(s, now)
    expect(buildDay(s, now, { ...opts, until: '09:20' }, false).issue).toContain('不足')
    expect(buildDay(s, now, { ...opts, study: 181 }, false).preview).toBeUndefined()
    const d = buildDay(s, now, opts, false).preview!
    s.agent!.permission = 'suggest'
    expect(checkDay(s, now, d)).toContain('仅建议')
    s.agent!.permission = 'confirm'
    s.healthPlan = d.plan
    expect(checkDay(s, now, d)).toContain('已有变化')
  })
  it('学习延期后保留实际时段与独立勾选，顺延其余待办', () => {
    const s = fixture()
    const p = buildDay(s, now, { ...defaults(s, now), start: '11:00' }, false).preview!.plan
    s.healthPlan = { ...p, done: [1] }
    study(s, '11:00', '12:00')
    const saved = structuredClone(s)
    const later = at('12:00')
    expect(needsShift(s, later)).toBe(true)
    const d = buildDay(
      s,
      later,
      { ...defaults(s, later), start: '12:00', delay: 10 },
      true,
    ).preview!
    expect(d.locked).toEqual([0, 1])
    expect(d.plan.times).toEqual(['11:00', '11:25', '12:10'])
    expect(checkDay(s, later, d)).toBeUndefined()
    expect(s).toEqual(saved)
    expect(reviewDay(s, later).matched).toEqual([1500, 0, 0])
    expect(reviewDay(s, later).timer).toBe(3600)
    expect(reviewDay(s, later).rows[2]?.actual).toBe(0)
  })
  it('已确认的反馈与记忆影响默认值，暂停记忆后恢复标准', () => {
    const s = fixture()
    s.agent = profileSchema.parse({
      pace: { date, value: '有点紧张' },
      memories: [
        {
          id: 'a',
          kind: 'study',
          text: '晚上学习',
          source: 'chat',
          enabled: true,
          confirmedAt: now,
        },
      ],
    })
    expect(defaults(s, now)).toMatchObject({ study: 20, rest: 10, evening: true })
    s.agent.memoryOn = false
    expect(defaults(s, now)).toMatchObject({ study: 25, rest: 5, evening: false })
    expect(snapshotSchema.safeParse(s).success).toBe(true)
  })
  it('从中文对话识别今日规划、调整和复盘，不把明天的要求直接排到今天', () => {
    expect(interpret('我昨晚没睡好，晚上需要复习数据结构，帮我安排一下今天。', now)).toMatchObject({
      type: 'daily',
      page: 'new',
    })
    expect(interpret('学习延长了半小时，请调整计划', now)).toMatchObject({
      type: 'daily',
      page: 'shift',
    })
    expect(interpret('今天的计划完成得如何', now)).toMatchObject({ type: 'daily', page: 'review' })
    expect(interpret('帮我安排明天下午', now)?.type).not.toBe('daily')
  })
})
describe('主动关怀与画像', () => {
  it('按可用时长提示，遵守免打扰、暂停、推迟和频率限制', () => {
    const s = fixture()
    const offer = careOffer(s, now)!
    expect(offer.actions[0]).toMatchObject({ kind: 'break', minutes: 5 })
    expect(offer.actions.some((a) => a.kind === 'study')).toBe(false)
    expect(careOffer(s, at('09:22'), undefined, 0)).toBeUndefined()
    expect(careOffer(s, at('10:10'), undefined, 4)).toBeUndefined()
    s.preferences.quietPlaces = ['library']
    expect(careOffer(s, now, 'library')).toBeUndefined()
    s.agent!.deferUntil = now + 600000
    expect(careOffer(s, now)).toBeUndefined()
    expect(careOffer(s, now + 600000)).toBeDefined()
    s.agent!.lastPrompt = { key: 'other', at: now, handled: true }
    expect(careOffer(s, now + 600000)).toBeUndefined()
    s.agent!.dismissed = date
    expect(careOffer(s, at('13:00'))).toBeUndefined()
  })
  it('学习、午休和夜间静音期间不出现主动提示', () => {
    const s = fixture()
    const a = reducer(s, {
      command: { type: 'startStudy', title: '学习', seated: false, intervalSec: 1500 },
      stamp: { now, id: 'a' },
    })
    expect(careOffer(a, now)).toBeUndefined()
    const b = reducer(s, {
      command: { type: 'startActivity', kind: 'nap', plannedSec: 900 },
      stamp: { now, id: 'b' },
    })
    expect(careOffer(b, now)).toBeUndefined()
    s.windDowns.push({
      id: 'w',
      revision: 1,
      createdAt: now,
      updatedAt: now,
      note: '',
      closedAt: now,
      quietUntil: now + 3600000,
    })
    expect(careOffer(s, now)).toBeUndefined()
  })
  it('计划提醒按时出现，已勾选的任务不再提醒', () => {
    const s = fixture()
    s.healthPlan = buildDay(s, now, { ...defaults(s, now), remind: true }, false).preview!.plan
    expect(careOffer(s, at('09:05'))?.scheduled).toBe(true)
    s.healthPlan.done = [0]
    expect(careOffer(s, at('09:05'))).toBeUndefined()
  })
  it('画像用自然日去重，缺失睡眠日不按零计入', () => {
    const s = fixture()
    study(s, '19:05', '19:15')
    study(s, '20:01', '20:03')
    const v = observations(s, at('21:00'))
    expect(v.late).toBe(1)
    expect(v.days).toBe(1)
    expect(v.start).toBe(dayKey(at('00:00') - 13 * 86400000))
    expect(v.recent.min).toBeUndefined()
  })
})

it('空档不足时只按明确选择缩短未完成的待办', () => {
  const s = fixture()
  const opts = defaults(s, now)
  s.healthPlan = buildDay(s, now, opts, false).preview!.plan
  s.healthPlan.done = [0]
  const update = { ...opts, delay: 5, until: '09:50' }
  expect(buildDay(s, now, update, true).issue).toContain('不足')
  const preview = buildDay(s, now, { ...update, maxDuration: 5 }, true).preview!
  expect(preview.plan.steps.map((a) => a.minutes)).toEqual([25, 5, 5])
  expect(s.healthPlan.steps[2]?.minutes).toBe(15)
})
