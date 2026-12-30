import { expect, it } from 'vitest'
import { Cadence, pace, reviewText } from '../../src/domain/coach'
import { snapshotSchema } from '../../src/domain/model'
import { scenario, at } from '../fixtures/scenario'
it('只在连续动作间比较节奏，打断后不包含暂停', () => {
  const c = new Cadence()
  for (const t of [0, 2000, 4100, 6000]) c.record(t)
  expect(pace(c.intervals)).toContain('稳定')
  c.interrupt()
  c.record(19000)
  expect(c.intervals).toHaveLength(3)
  expect(reviewText('深蹲', 22, 5, 6, '节奏有变化', '舒服些了')).toBe(
    '深蹲，用时 22 秒，完整识别 5 次，本人核对 6 次，节奏有变化，感受 · 舒服些了',
  )
})
it('摄像头完整跟练使用真实时长，跳过或超出三步的结果不保存', () => {
  const ctx = scenario()
  ctx.set('14:01')
  for (const n of [0, 4, 1])
    ctx.send({
      type: 'confirmStretch',
      posture: '坐姿',
      completedSteps: n,
      spans: [{ start: at('14:00'), end: at('14:00') + 8723 }],
    })
  const result = snapshotSchema.parse(ctx.state)
  expect(result.activities).toHaveLength(1)
  expect(result.activities[0]).toMatchObject({ count: 3, actualSec: 8, countSource: 'pose' })
})
