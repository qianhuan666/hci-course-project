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

import { courses, coursePlan, defaults, finishRounds } from '../../src/domain/campusCourses'
it('六套舒展、三套唤醒按预算编排，坐姿不编排踏步', () => {
  const o = defaults('wake', new URLSearchParams())
  for (const course of courses)
    expect(coursePlan('stretch', { ...o, course: course.id }).reduce((n, p) => n + p.sec, 0)).toBe(
      course.min * 60,
    )
  for (const minutes of [1, 3, 5]) {
    const plan = coursePlan('wake', { ...o, minutes })
    expect(plan.reduce((n, p) => n + p.sec, 0)).toBe(minutes * 60)
    expect(plan.some((p) => p.move === 17)).toBe(false)
  }
})
it('呼吸变速按完整轮次核算，暂停和最后半轮不计入', () => {
  const plan = coursePlan('breathe', { ...defaults('breathe', new URLSearchParams()), minutes: 3 })
  expect(plan.length).toBe(25)
  plan[1]!.sec = 5
  let r = createRun({ ...wake(0).data, module: 'breathe', segments: plan, cycle: 7 }, 0)
  r = change(r, 11000, 'pause')
  r = change(r, 15000, 'resume')
  r = finishRounds(change(r, 17300, 'finish'))
  expect(totalMs(r)).toBe(12000)
  expect(confirmedRun(r, 18000)).toBe(true)
})
