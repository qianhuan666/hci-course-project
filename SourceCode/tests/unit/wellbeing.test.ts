import { expect, it } from 'vitest'
import { scenario, start, at } from '../fixtures/scenario'
import { initialState, snapshotSchema } from '../../src/domain/model'
import {
  recentFit,
  moodWeek,
  examActive,
  planSchema,
  type DiaryEntry,
} from '../../src/domain/wellbeing'
import { keys, summarize } from '../../src/features/ai/summary'
import { parseActions, readSteps, localPlan, totalMinutes } from '../../src/features/ai/actions'
import { currentReminder, dailySummary } from '../../src/domain/selectors'
import { contextualAdvice, studyOffer } from '../../src/domain/selectors/health'
import { startOfWeek } from '../../src/domain/selectors/progress'
const date = '2026-12-17'
const entry: DiaryEntry = {
  date,
  note: 'private-note',
  source: 'private-source',
  visible: false,
  mood: '低落',
}
it('老数据无需迁移，日记按日期唯一，拒绝未来和超限，删除保留当天自评', () => {
  const c = scenario()
  expect(snapshotSchema.parse(initialState()).diary).toBeUndefined()
  c.send({ type: 'checkIn', answer: '眼睛累', phase: 'daily' })
  c.send({ type: 'diary', date, entry })
  c.send({ type: 'diary', date, entry: { ...entry, mood: '开心' } })
  c.send({ type: 'diary', date, entry: { ...entry, note: 'x'.repeat(501) } })
  c.send({ type: 'diary', date: '2026-12-18', entry: { ...entry, date: '2026-12-18' } })
  expect(c.state.diary).toEqual([{ ...entry, mood: '开心' }])
  c.send({ type: 'diary', date })
  expect(c.state.diary).toEqual([])
  expect(c.state.checkIns[0]?.answer).toBe('眼睛累')
})
it('压力与日记只在本机归纳，即使全选模型摘要也不包含私密内容', () => {
  const c = scenario()
  c.send({ type: 'diary', date, entry })
  c.send(start)
  c.send({ type: 'logStress', studyId: c.state.studies[0]!.id, reason: '复习', shared: true })
  const id = c.state.stress[0]!.id
  c.send({ type: 'editStress', id, reason: 'private-source' })
  const now = at('14:10')
  expect(moodWeek(c.state, startOfWeek(now)).sources).toEqual([
    { label: 'private-source', count: 2 },
  ])
  expect(summarize(c.state, { end: now, length: 7 }, now, [...keys])).not.toMatch(/private|低落/)
  c.send({ type: 'deleteStress', id })
  expect(moodWeek(c.state, startOfWeek(now)).stress).toHaveLength(0)
})
it('自适应按本人选择启用，连续延后和考试周都可解释，保持原默认', () => {
  const c = scenario()
  c.send(start)
  for (const time of ['14:50', '14:55']) {
    c.set(time)
    c.send({ type: 'respondReminder', reminderId: currentReminder(c.state)!.id, choice: 'later' })
  }
  c.set('15:01')
  c.send({ type: 'endStudy', studyId: c.state.studies[0]!.id })
  const offer = () => studyOffer(c.state, c.clock.now())
  expect(offer()).toBeUndefined()
  c.send({ type: 'preferences', patch: { adaptiveStudy: true } })
  expect(offer()?.minutes).toBe(55)
  c.send({ type: 'preferences', patch: { examUntil: date } })
  expect(offer()?.minutes).toBe(25)
  expect(c.state.preferences.intervalSec).toBe(3000)
  c.set('2026-12-18T11:00')
  expect(examActive(c.state, c.clock.now())).toBe(false)
  c.set('2026-12-25T11:00')
  expect(offer()).toBeUndefined()
})
it('学习疲劳仅用于自适应首次建议，不改变原始提醒', () => {
  const c = scenario()
  c.send(start)
  const studyId = c.state.studies[0]!.id
  c.send({ type: 'recordFatigue', studyId, tags: ['眼睛疲劳'] })
  c.send({ type: 'endStudy', studyId })
  c.send({ type: 'preferences', patch: { adaptiveStudy: true } })
  expect(studyOffer(c.state, c.clock.now())).toMatchObject({ minutes: 40, original: 50 })
})
it('学习、运动、午休与短休支持中英文数字，拒绝含糊、越界和查询类输入', () => {
  expect(parseActions('请帮我学习微积分二十五分钟')?.[0]).toEqual({
    kind: 'study',
    title: '微积分',
    minutes: 25,
  })
  expect(parseActions('午休半个小时')?.[0]?.minutes).toBe(30)
  expect(parseActions('开始午休半小时')?.[0]?.minutes).toBe(30)
  expect(parseActions('跑步 10 分钟')?.[0]?.kind).toBe('run')
  expect(parseActions('学习25分钟，再休息5分钟')?.map((v) => v.kind)).toEqual(['study', 'break'])
  expect(parseActions('散步十分钟')?.[0]?.kind).toBe('walk')
  for (const text of [
    '学习-1分钟',
    '学习25分钟有什么好处',
    '休息3.5分钟',
    '学习200分钟',
    '我今天学习了多久？',
    '不要午休20分钟',
    '明天学习10分钟',
    '学习5分钟后再提醒我',
    '学习20分钟，给我建议',
  ])
    expect(parseActions(text), text).toBeUndefined()
})
it('模型只能生成符合时长和枚举限制的草稿，超出预算和额外操作均拒绝', () => {
  const a = { title: '散步', minutes: 5, kind: 'walk' }
  expect(readSteps(JSON.stringify([a]), 5)).toEqual([a])
  for (const value of [
    [{ ...a, command: 'start' }],
    [a, a],
    [{ ...a, kind: 'delete' }],
    [{ ...a, minutes: 0 }],
    [],
    {},
  ])
    expect(readSteps(JSON.stringify(value), 5)).toBeUndefined()
  for (const budget of [1, 5, 12, 30, 180, 359, 360])
    for (const goal of ['复习', '散步', '午休']) {
      const steps = localPlan(goal, budget, 50)
      expect(totalMinutes(steps)).toBe(budget)
      expect(planSchema.safeParse({ goal, date, budget, steps, done: [] }).success).toBe(true)
    }
})
it('计划标记不生成活动，拒绝重复索引和越界修改', () => {
  const c = scenario()
  const plan = { date, goal: '学习', budget: 30, steps: localPlan('学习', 30, 50), done: [0] }
  c.send({ type: 'healthPlan', plan })
  c.send({ type: 'healthPlan', plan: { ...plan, done: [0, 0] } })
  c.send({ type: 'healthPlan', plan: { ...plan, budget: 2 } })
  expect(snapshotSchema.parse(c.state).healthPlan).toEqual(plan)
  expect(c.state.studies).toHaveLength(0)
  c.send({ type: 'healthPlan' })
  expect(c.state.healthPlan).toBeUndefined()
})
it('评价只在明确授权后影响七天内同场景，可撤回，删除感受时一起清除', () => {
  const c = scenario()
  c.send({ type: 'startActivity', kind: 'walk', place: 'outdoor', plannedSec: 300 })
  const activityId = c.state.activities[0]!.id
  c.set('14:05')
  c.send({
    type: 'confirmActivity',
    activityId,
    seconds: 300,
    count: null,
    corrected: false,
    source: 'timer',
  })
  const rate = (personalize: boolean) =>
    c.send({ type: 'fit', activityId, fit: { value: '合适', personalize } })
  c.send({ type: 'checkIn', activityId, phase: 'after', answer: '没变化' })
  const now = at('14:30')
  rate(false)
  expect(recentFit(c.state, 'outdoor', now)).toBeUndefined()
  rate(true)
  expect(recentFit(c.state, 'library', now)).toBeUndefined()
  expect(contextualAdvice(c.state, now, 'outdoor', 5, dailySummary(c.state, now)).first).toBe(
    'walk',
  )
  expect(recentFit(c.state, 'outdoor', now + 7 * 86400000)).toBeUndefined()
  c.send({ type: 'fit', activityId })
  expect(recentFit(c.state, 'outdoor', now)).toBeUndefined()
  rate(true)
  c.send({ type: 'checkIn', activityId, phase: 'after', answer: null })
  expect(recentFit(c.state, 'outdoor', now)).toBeUndefined()
})
