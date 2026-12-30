import { describe, it, expect } from 'vitest'
import { activeMemories, profileSchema, defaultProfile } from '../../src/domain/agent'
import { initialState, snapshotSchema } from '../../src/domain/model'
import { campusTime } from '../../src/domain/time'
import {
  decodeCall,
  interpret,
  extractMemories,
  sportSchema,
  functions,
} from '../../src/features/ai/agentTools'

const now = campusTime('2026-12-17T14:00')
const call = (name: string, args: unknown) =>
  decodeCall(JSON.stringify({ call: { name, arguments: JSON.stringify(args) } }), now)
describe('杉团工具和草稿', () => {
  it('本机补记保留项目、日期与结束时刻，追问只改时长', () => {
    const draft = interpret('刚刚打了半小时羽毛球。', now)
    if (draft?.type !== 'sport') throw new Error('缺少运动草稿')
    expect(draft.value).toEqual({
      name: '羽毛球',
      kind: 'ball',
      minutes: 30,
      end: '2026-12-17T14:00',
    })
    expect(interpret('改成 45 分钟', now + 120000, draft)).toEqual({
      ...draft,
      value: { ...draft.value, minutes: 45 },
    })
    expect(interpret('改成 30 分钟', now)?.type).toBe('reply')
    expect(interpret('改成学习30分钟', now, draft)?.type).toBe('reply')
    expect(interpret('取消', now, draft)?.type).toBe('cancel')
    expect(interpret('昨天晚上打了20分钟羽毛球', now)?.type).toBe('reply')
    expect(interpret('不要补记刚打了30分钟羽毛球', now)).toBeUndefined()
    expect(sportSchema.safeParse({ ...draft.value, end: '2026-02-30T10:00' }).success).toBe(false)
  })
  it('查询、分段和即时计时明确区分', () => {
    expect(interpret('查今天的记录', now)?.type).toBe('records')
    expect(interpret('下一节课是什么', now)?.type).toBe('schedule')
    expect(interpret('学习 25 分钟', now)?.type).toBe('timer')
    expect(interpret('学习25分钟，再休息5分钟', now)?.type).toBe('steps')
  })
  it('只接受白名单函数、严格参数，模型文本不转成操作', () => {
    expect(functions).toHaveLength(5)
    expect(call('record_sport', { kind: 'run', minutes: 16, name: '慢跑' })).toMatchObject({
      type: 'sport',
      value: { minutes: 16 },
    })
    expect(call('start_timer', { kind: 'study', minutes: 30, title: '复习' }).type).toBe('timer')
    expect(call('query_records', { days: 7 })).toMatchObject({ period: { length: 7 } })
    expect(call('query_schedule', {}).type).toBe('schedule')
    expect(call('suggest_memory', { kind: 'study', text: '喜欢早读' }).type).toBe('memory')
    expect(decodeCall(JSON.stringify({ answer: '学习20分钟' }), now).type).toBe('reply')
    expect(() => call('delete_records', {})).toThrow()
    expect(() => call('record_sport', { kind: 'run', name: '跑步', minutes: 0 })).toThrow()
    expect(() => call('query_records', { days: 30, private: true })).toThrow()
    expect(() => call('start_timer', { kind: 'study', title: '复习', minutes: 181 })).toThrow()
    expect(() => decodeCall('broken', now)).toThrow()
  })
  it('旧记录默认自主管理，记忆只使用已确认、未过期且启用的条目', () => {
    expect(snapshotSchema.parse(initialState()).agent).toBeUndefined()
    expect(defaultProfile.care).toBe(false)
    expect(profileSchema.parse({ mode: 'agent' }).care).toBe(true)
    expect(profileSchema.parse({ mode: 'agent', care: false }).care).toBe(false)
    const candidates = extractMemories(
      '记住我一般晚上学习效率高，不喜欢早起跑步，最近在准备期末考试',
    )
    expect(candidates.map((c) => c.kind)).toEqual(['study', 'movement', 'goal'])
    expect(extractMemories('别记住我喜欢早读')).toEqual([])
    const memories = candidates.map((item, i) => ({
      ...item,
      id: String(i),
      source: 'chat',
      enabled: i !== 1,
      confirmedAt: now,
      until: i === 0 ? '2026-12-16' : '2026-12-17',
    }))
    const p = profileSchema.parse({ memories })
    expect(activeMemories(p, '2026-12-17')).toEqual([memories[2]])
    expect(activeMemories(p, '2026-12-18')).toEqual([])
    expect(activeMemories({ ...p, memoryOn: false }, '2026-12-16')).toEqual([])
  })
})

it('感受只提供选择，明确的计时与排期保留优先级', () => {
  const time = Date.now()
  expect(interpret('我有点累', time)).toEqual({ type: 'support', need: 'rest' })
  expect(interpret('我只想坐一会儿', time)).toEqual({ type: 'support', need: 'listen' })
  expect(interpret('帮我安排今天，昨晚没睡好', time)).toMatchObject({ type: 'daily' })
  expect(interpret('步行10分钟', time)).toMatchObject({ type: 'timer' })
})

it('散步的口语表达只给出建议，保留否定、计时和运动补记语义', () => {
  const time = Date.now()
  for (const q of [
    '我想出去走走',
    '想出去散步',
    '想走走',
    '我想散步',
    '想去走一走',
    '想出门散散步',
    '我想要出去走走。',
  ]) {
    expect(interpret(q, time), q).toEqual({ type: 'support', need: 'move' })
  }
  expect(interpret('我不想出去散步', time)).toBeUndefined()
  expect(interpret('我不想出去走走', time)).toBeUndefined()
  expect(interpret('散步 15 分钟', time)).toMatchObject({
    type: 'timer',
    value: { kind: 'walk', minutes: 15 },
  })
  expect(interpret('我刚出去散步 15 分钟', time)).toMatchObject({
    type: 'sport',
    value: { kind: 'walk', minutes: 15 },
  })
})
