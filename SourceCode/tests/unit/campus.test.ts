import { expect, it } from 'vitest'
import {
  part,
  change,
  createRun,
  tick,
  totalMs,
  confirmedRun,
  recordReps,
  followDemo,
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

import { Combination } from '../../src/domain/campusTracker'
import { acceptSteps } from '../../src/domain/campusSession'
import { snapshotSchema } from '../../src/domain/model'
it('连续姿态按 Y T W 回位顺序计组，跳过 T、静止、重复帧不增加', () => {
  const tracker = new Combination(16)
  let time = 0,
    total = 0
  function hold(name: string, n = 5) {
    const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }))
    for (const i of [0, 1]) {
      const side = i ? 1 : -1
      points[11 + i]!.x = 0.5 + side * 0.1
      points[13 + i]!.y = name === 'Y' ? 0.38 : name === 'T' ? 0.5 : 0.62
      points[15 + i]!.x = 0.5 + side * 0.32
      points[15 + i]!.y = name === 'rest' ? 0.78 : name === 'T' ? 0.5 : 0.24
    }
    for (let i = 0; i < n; i++) total += tracker.update(points, (time += 100)).increment
  }
  hold('rest', 40)
  hold('Y')
  hold('W')
  hold('rest')
  expect(total).toBe(0)
  hold('Y')
  hold('T')
  hold('W')
  hold('rest', 10)
  expect(total).toBe(1)
  hold('Y')
  hold('T')
  time += 2000
  hold('W')
  hold('rest')
  expect(total).toBe(1)
})
it('虚拟路线停步不推进，重放不重复计步，走到终点停止', () => {
  const r = wake(0)
  r.data.module = 'walk'
  r.data.route = 'lake'
  r.data.segments = [{ ...part('湖', 200, 2), count: 0, source: 'pose' }]
  r.tracking = true
  r.since = null
  r.data.destination = true
  const one = acceptSteps(r, 1500, 1)
  expect(acceptSteps(one, 1500, 1)).toBe(one)
  expect(tick(one, 10000)).toBe(one)
  const last = acceptSteps(one, 11000, 285)
  expect(last.status).toBe('review')
  expect(last.data.progress).toBe(1)
  expect(totalMs(last)).toBeLessThan(2000)
})
it('新课程超过九组可存档，更正不改变原始组数，删除清除数据', () => {
  const c = scenario(),
    now = c.clock.now()
  const r = change(wake(now - 12000), now, 'finish')
  r.data.module = 'stretch'
  r.data.segments[0]!.count = 12
  r.data.segments[0]!.source = 'pose'
  c.send({ type: 'confirmCampus', run: r })
  const a = snapshotSchema.parse(c.state).activities[0]!
  expect(a.count).toBe(12)
  c.send({ type: 'editActivity', activityId: a.id, seconds: 12, count: 10 })
  expect(c.state.activities[0]?.count).toBe(10)
  expect(c.state.activities[0]?.campusSession?.segments[0]?.count).toBe(12)
  c.send({ type: 'deleteRecord', kind: 'activity', id: a.id })
  expect(c.state.activities).toHaveLength(0)
})

function quickCamera() {
  const options = defaults('stretch', new URLSearchParams())
  expect(options.course).toBe('quick')
  const segments = coursePlan('stretch', options).map((p) => ({ ...p, target: 3 }))
  expect(segments.map((s) => s.move)).toEqual([1, 2, 3])
  const r = createRun({ ...wake(0).data, module: 'stretch', courseId: 'quick', segments }, 0)
  r.tracking = true
  r.since = null
  return r
}
it('快速放松相机每步识别三次才换步，入镜等待不计时', () => {
  let r = quickCamera()
  for (let i = 0; i < 3; i++) {
    const start = 5000 + i * 30000
    r = recordReps(r, start, 0)
    r = recordReps(r, start + 2000, 1)
    r = tick(r, start + 21000)
    expect(r.index).toBe(i)
    r = recordReps(r, start + 23000, 1)
    r = recordReps(r, start + 25000, 1)
    expect(r.since).toBeNull()
  }
  expect(totalMs(r)).toBe(75000)
  expect(r.data.segments.every((p) => p.count === 3 && p.result === 'done')).toBe(true)
  expect(confirmedRun(r, 90000)).toBe(true)
})
it('暂停后关闭相机，保留已识别次数并按剩余时间跟示范', () => {
  let r = recordReps(quickCamera(), 1000, 0)
  r = recordReps(r, 3000, 1)
  r = change(r, 5000, 'pause')
  expect(recordReps(r, 5500, 1)).toBe(r)
  r = followDemo(r, 6000)
  expect(r.since).toBeNull()
  r = tick(change(r, 10000, 'resume'), 66000)
  expect(r.data.segments.map((s) => s.count)).toEqual([1, null, null])
  expect(totalMs(r)).toBe(60000)
  expect(confirmedRun(r, 66000)).toBe(true)
})
