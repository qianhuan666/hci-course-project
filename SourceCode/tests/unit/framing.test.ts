import { it, expect } from 'vitest'
import {
  FrameBudget,
  LandmarkFilter,
  missingPart,
  ReadyGate,
  regions,
} from '../../src/domain/framing'
const good = { x: 0.5, y: 0.4, visibility: 1 }
it('取景按动作检查必要部位，左右分开', () => {
  const p = Array.from({ length: 33 }, () => good)
  p[27] = { ...good, visibility: 0.2 }
  expect(missingPart(p, regions.squat)).toContain('左脚踝')
  expect(missingPart(p, regions.posture)).toBe('')
  p[28] = p[27]!
  expect(missingPart(p, regions.squat)).toContain('双脚踝')
})
it('连续稳定三秒才开始，遮挡和移动重置准备', () => {
  const g = new ReadyGate()
  for (let at = 0; at < 3000; at += 500) expect(g.update(true, at, good)).toBeGreaterThan(0)
  expect(g.update(false, 3000)).toBeUndefined()
  expect(g.update(true, 3100, good)).toBe(3)
  expect(g.update(true, 3700, { ...good, x: 0.65 })).toBe(3)
  for (let at = 4200; at <= 6700; at += 500) g.update(true, at, { ...good, x: 0.65 })
  expect(g.update(true, 6800, good)).toBe(0)
  expect(g.update(true, 7900, good)).toBe(3)
})
it('微小抖动被平滑，丢点和中断不补帧', () => {
  const filter = new LandmarkFilter()
  filter.update([good], 0)
  const next = { ...good, x: 0.52 }
  expect(filter.update([next], 100)[0]!.x).toBeCloseTo(0.509)
  expect(filter.update([], 190)).toEqual([])
  expect(filter.update([next], 200)).toEqual([next])
  expect(filter.update([good], 900)).toEqual([good])
})
it('高负载降低采样频率和分辨率，恢复时有滞后', () => {
  const b = new FrameBudget(95)
  const run = (ms: number) => Array.from({ length: 24 }, () => b.sample(ms)).at(-1)
  expect(run(140)).toBe(480)
  expect(b.interval).toBeGreaterThan(95)
  expect(run(68)).toBeUndefined()
  expect(run(10)).toBe(640)
  expect(b.interval).toBe(95)
})
