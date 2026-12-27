import { describe, it, expect } from 'vitest'
import { readStream, endpoint } from '../../src/features/ai/client'
import { localCards, localSummary, summarize } from '../../src/features/ai/summary'
import { at, scenario, start, libraryReturn } from '../fixtures/scenario'
import { campusTime } from '../../src/domain/time'
import { snapshotSchema } from '../../src/domain/model'

const stream = (text: string) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const byte of new TextEncoder().encode(text)) c.enqueue(Uint8Array.of(byte))
      c.close()
    },
  })
describe('模型响应与地址', () => {
  it('逐字节解码中文，忽略思考字段和心跳', async () => {
    const chunks: string[] = []
    const data =
      ':ping\r\ndata: {"choices":[{"delta":{"reasoning_content":"ignore"}}]}\r\ndata: {"choices":[{"delta":{"content":"你好"}}]}\n\ndata: [DONE]'
    expect(await readStream(stream(data), (v) => chunks.push(v))).toBe('你好')
    expect(chunks).toEqual(['你好'])
  })
  it('中断不保存半截回答', async () => {
    await expect(
      readStream(stream('data: {"choices":[{"delta":{"content":"一半"}}]}\n'), () => {}),
    ).rejects.toThrow('中断')
  })
  it('拒绝明文地址、内嵌凭据和查询参数', () => {
    for (const url of [
      'http://a.test/v1',
      'https://key@a.test/v1',
      'https://a.test/chat?key=abc',
      'https://a.test',
    ])
      expect(endpoint(url)).toBeUndefined()
    expect(endpoint('https://a.test/v1/chat/completions')?.host).toBe('a.test')
  })
})
describe('杉团本地摘要', () => {
  it('运动目标快捷问题只在授权运动统计后附带本周进度', () => {
    const ctx = scenario()
    ctx.send({ type: 'setGoal', goal: { unit: 'minutes', target: 30 }, nextWeek: false })
    const p = { goal: true, end: ctx.clock.now(), length: 1 }
    expect(summarize(ctx.state, p, p.end, ['study'])).toBe('')
    expect(summarize(ctx.state, p, p.end, ['move'])).toContain('0/30 分钟')
  })
  it('不混入未授权任务、感受或睡眠，保留待核实间歇', () => {
    const ctx = libraryReturn()
    const p = { end: at('14:52'), length: 1 }
    const text = summarize(ctx.state, p, p.end, ['study'])
    expect(text).toContain('00:52:00')
    expect(text).toContain('待核实 1 段')
    expect(text).not.toMatch(/复习图|睡眠|运动|情绪/)
    expect(summarize(ctx.state, p, p.end, [])).toBe('')
    expect(summarize(ctx.state, p, p.end, ['notes'])).toContain('复习图 3')
  })
  it('跨日按学习页规则统计，区分未记录和零次间歇', () => {
    const ctx = scenario()
    ctx.set('23:50')
    ctx.send(start)
    ctx.set('2026-12-18T00:20')
    ctx.send({ type: 'endStudy', studyId: ctx.state.studies[0]!.id })
    const now = ctx.clock.now()
    const fields = localSummary(ctx.state, { end: now, length: 1 }, now)
    const rows = localCards(ctx.state, { end: now, length: 1 }, now)[0]!.rows
    expect(rows.map((row) => row.value)).toEqual(['00:20:00', '0 次', null, null])
    expect(fields.study).toContain('00:20:00')
    expect(fields.study).toContain('确认间歇 0 次')
    expect(fields.move).toContain('未记录')
    expect(fields.sleep).toContain('未记录')
    expect(localSummary(ctx.state, { end: at('23:50'), length: 1 }, now).study).toContain(
      '00:10:00',
    )
  })
  it('睡眠按醒来日计算平均，保留有效天数，筛选不外泄', () => {
    const ctx = scenario()
    ctx.send({ type: 'saveSleep', asleepAt: campusTime('2026-12-16T23:00'), awakeAt: at('07:00') })
    const p = { end: ctx.clock.now(), length: 7, metrics: ['sleep'] as const }
    const text = summarize(ctx.state, p, p.end, ['sleep', 'study', 'notes'])
    const cards = localCards(ctx.state, p, p.end)
    expect(cards.map((c) => c.rows.map((r) => [r.value, r.days]))).toEqual([
      [['08:00:00', '1/7 天']],
      [[null, undefined]],
    ])
    expect(text).toContain('日均睡眠 08:00:00（有记录 1/7 天）')
    expect(text).toContain('2026-12-04 至 2026-12-10')
    expect(text).not.toMatch(/学习|任务/)
  })
  it('按周报的场景和指标过滤', () => {
    const ctx = scenario()
    ctx.send({ type: 'suggestion', kind: 'walk', choice: 'accept', place: 'library' })
    const p = { end: ctx.clock.now(), length: 7, scene: 'library', metric: 'accepted' } as const
    expect(localSummary(ctx.state, p, p.end).suggestions).toContain('接受建议 1 次')
    expect(localSummary(ctx.state, { ...p, scene: 'dorm' }, p.end).suggestions).toContain(
      '接受建议 0 次',
    )
    expect(summarize(ctx.state, p, p.end, ['study', 'move'])).toBe('')
  })
  it('旧记录可读，手动保存的复盘可读，密钥不能混入持久化字段', () => {
    const s = scenario().state
    expect(snapshotSchema.parse(s).aiReviews).toBeUndefined()
    const saved = snapshotSchema.parse({
      ...s,
      aiReviews: [{ at: at('14:10'), text: '今日小结', key: 'not-stored' }],
    })
    expect(saved.aiReviews).toEqual([{ at: at('14:10'), text: '今日小结' }])
  })
})
