import { expect, it } from 'vitest'
import {
  part,
  change,
  createRun,
  tick,
  totalMs,
  confirmedRun,
} from '../../src/domain/campusSession'
import { scenario } from '../fixtures/scenario'
function wake(now: number) {
  return createRun(
    {
      version: 1,
      sessionId: 'wake-1',
      courseId: 'wake',
      module: 'wake',
      title: '校园唤醒',
      seated: true,
      segments: [part('A', 30, 0), part('B', 40, 1), part('C', 110, 2)],
    },
    now,
  )
}
it('唤醒跳过 30 秒和暂停 20 秒只计 150 秒，切片不重叠', () => {
  let r = change(wake(0), 40000, 'skip')
  r = change(r, 50000, 'pause')
  r = change(r, 70000, 'resume')
  r = tick(r, 200000)
  expect(totalMs(r)).toBe(150000)
  expect(confirmedRun(r, 200000)).toBe(true)
  expect(confirmedRun({ ...r, tour: true }, 200000)).toBe(false)
})
it('正式确认只写一条，拒绝重复会话与重叠区间', () => {
  const c = scenario()
  const now = c.clock.now()
  const r = change(wake(now - 20000), now, 'finish')
  c.send({ type: 'confirmCampus', run: r })
  c.send({ type: 'confirmCampus', run: r })
  expect(c.state.activities).toHaveLength(1)
  expect(c.state.activities[0]?.actualSec).toBe(20)
})
