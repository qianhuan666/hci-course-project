import { expect, it } from 'vitest'
import { StudioTracker, GestureControl, routines } from '../../src/domain/studio'
import { scenario, start, at } from '../fixtures/scenario'
import { coachGrowth } from '../../src/domain/selectors/coachGrowth'
import { growthReport } from '../../src/domain/selectors/growthReport'
import { snapshotSchema } from '../../src/domain/model'
function body() {
  return Array.from({ length: 33 }, (_, i) => ({
    x: i % 2 ? 0.62 : 0.38,
    y: i === 11 || i === 12 ? 0.4 : i >= 27 ? 0.88 : 0.65,
    visibility: 1,
  }))
}
it('每个校园动作须经过起点、目标、回位，持续姿势和遮挡不累加', () => {
  for (const key of routines) {
    const t = new StudioTracker(key)
    let at = 0
    function feed(p = body(), frames = 4, beat = true) {
      for (let i = 1; i < frames; i++) t.update(p, (at += 150), beat)
      return t.update(p, (at += 150), beat)
    }
    const view = feed(body(), 27)
    if (key === 'heel') {
      expect(view.ready).toBeFalsy()
      continue
    }
    expect(view.ready, key).toBe(true)
    const p = body()
    if (key === 'fruit' || key === 'bend') {
      p[11]!.x += view.target === 'left' ? 0.15 : -0.15
      p[12]!.x += view.target === 'left' ? 0.15 : -0.15
    } else if (key === 'step') {
      p[23]!.x += 0.1
      p[27]!.x = 0.87
    } else if (key === 'lunge') {
      p[23]!.y = p[24]!.y = 0.71
      p[27]!.y = 0.8
    } else if (key === 'sideLift') {
      p[27]!.x = 0.86
      p[27]!.y = 0.74
    } else if (key === 'high' || key === 'march') {
      p[27]!.y = 0.74
      p[25]!.y = 0.5
    } else if (view.target === 'wide') {
      p[15]!.x = 0.87
      p[16]!.x = 0.13
      p[15]!.y = p[16]!.y = 0.4
    } else {
      if (view.target !== 'right') p[15]!.y = 0.2
      if (view.target !== 'left') p[16]!.y = 0.2
    }
    const base = body()
    if (key === 'open') {
      base[15]!.x = 0.53
      base[16]!.x = 0.47
      feed(base)
    }
    if (key === 'beat') {
      feed(p, 4, false)
      expect(feed(base).count).toBe(0)
    }
    expect(feed(p, 10).count, key).toBe(0)
    expect(feed(base, 10).count, key).toBe(1)
    feed(p)
    feed([], 2)
    expect(feed(base, 30).count, key).toBe(1)
  }
})
it('手势可撤回、保持确认、放下后解锁，训练中不挥手切换', () => {
  const g = new GestureControl()
  const p = body()
  p[15]!.y = p[16]!.y = 0.15
  let at = 0
  const check = (pose = p, training = false) => g.update(pose, (at += 200), training)
  expect(check()?.confirmed).toBe(false)
  expect(check(body())).toBeUndefined()
  for (let i = 0; i < 7; i++) expect(check()?.confirmed).toBe(false)
  expect(check()).toEqual({ candidate: 'start', confirmed: true })
  expect(check()).toBeUndefined()
  check(body())
  p[15]!.x = p[16]!.x = 0.5
  expect(check(p, true)?.candidate).toBe('chat')
  p[15]!.x = 0.37
  p[16]!.x = 0.63
  p[15]!.y = p[16]!.y = 0.46
  expect(check(p, true)?.candidate).toBe('pause')
  const wave = body()
  wave[16]!.y = 0.2
  for (let i = 0; i < 5; i++) {
    wave[16]!.x = i % 2 ? 0.48 : 0.24
    expect(check(wave, true)).toBeUndefined()
  }
  for (let i = 0; i < 4; i++) {
    wave[16]!.x = i % 2 ? 0.48 : 0.24
    check(wave)
  }
  expect(check(wave)?.candidate).toBe('next')
  expect(check(body())).toBeUndefined()
})
it('确认后才统计，修改、删除和自报撤销会重算', () => {
  const ctx = scenario()
  ctx.send(start)
  const studyId = ctx.state.studies[0]!.id
  ctx.send({ type: 'adjustment', studyId })
  ctx.send({ type: 'adjustment', studyId })
  ctx.set('14:01')
  ctx.send({ type: 'startActivity', kind: 'other', campus: 'beat', plannedSec: null })
  const activityId = ctx.state.activities[0]!.id
  ctx.set('14:02')
  function read() {
    const s = snapshotSchema.parse(ctx.state)
    return coachGrowth(s, growthReport(s, at('14:02'), 7).current, at('14:02'))
  }
  expect(read().rows).toHaveLength(0)
  expect(read().adjustments).toHaveLength(1)
  ctx.send({
    type: 'confirmActivity',
    activityId,
    seconds: 60,
    count: 0,
    source: 'timer',
    corrected: false,
  })
  expect(read()).toMatchObject({
    days: 1,
    breaks: 1,
    weekly: 1,
    rows: [{ activity: { count: 0, campus: 'beat' } }],
  })
  ctx.send({ type: 'editActivity', activityId, seconds: 60, count: 2 })
  expect(read().rows[0]?.activity.count).toBe(2)
  ctx.send({ type: 'deleteRecord', kind: 'activity', id: activityId })
  ctx.send({ type: 'adjustment', studyId, remove: at('14:00') })
  expect(read()).toMatchObject({ days: 0, breaks: 0, weekly: 0, rows: [], adjustments: [] })
})

it('肩颈按完整步骤更正，区分零次和空白，跨周期重算', () => {
  const ctx = scenario()
  ctx.set('14:02')
  ctx.send({
    type: 'confirmStretch',
    posture: '坐姿',
    completedSteps: 3,
    spans: [{ start: at('14:00'), end: at('14:01') }],
  })
  const activityId = ctx.state.activities[0]!.id
  function read(days: 7 | 30) {
    const now = at('14:02') + 10 * 86400000
    return coachGrowth(ctx.state, growthReport(ctx.state, now, days).current, now)
  }
  expect(read(7).shoulders).toHaveLength(0)
  expect(read(30).shoulders[0]?.activity.count).toBe(9)
  for (const count of [4, 0, null]) {
    ctx.send({ type: 'editActivity', activityId, seconds: 60, count })
    expect(read(30).shoulders[0]?.activity.count).toBe(count === 4 ? 9 : count)
  }
})
