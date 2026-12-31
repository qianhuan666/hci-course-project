import type { Landmark } from './posture'
import { missingPart, regions, ReadyGate } from './framing'
import { StretchRepTracker } from './stretchRecognition'
import { StudioTracker } from './studio'

export const countable = [1, 2, 3, 11, 13, 15, 16, 17, 18, 19]
type Frame = { ready: boolean; hint: string; increment: number }
const routines = {
  11: 'stretch',
  13: 'alternate',
  15: 'open',
  17: 'march',
  18: 'step',
  19: 'stretch',
} as const
// Each observation must match the next pose for a stable interval. Only a full return counts.
export class Combination {
  private index = 0
  private since?: number
  private last = -Infinity
  private readonly gate = new ReadyGate()
  private readonly stretch = new StretchRepTracker()
  private readonly studio?: StudioTracker
  private count = 0
  constructor(private readonly id: number) {
    const key = routines[id as keyof typeof routines]
    if (key) this.studio = new StudioTracker(key)
  }
  update(p: readonly Landmark[], at: number): Frame {
    if (at <= this.last) return { ready: false, hint: '等待新画面', increment: 0 }
    if (at - this.last > 550) {
      this.index = 0
      this.since = undefined
    }
    this.last = at
    if (this.studio) {
      const f = this.studio.update(p, at)
      const delta = f.count - this.count
      this.count = f.count
      return {
        ready: !f.lost && !f.countdown,
        hint: f.hint,
        increment: this.id === 13 ? (delta && f.count % 2 === 0 ? 1 : 0) : delta,
      }
    }
    const step = this.id === 1 ? 0 : this.id === 2 ? 1 : 2
    const needs =
      this.id === 16 ? regions.reach : [regions.shrug, regions.spread, regions.turn][step]!
    const missing = missingPart(p, needs)
    const distance = missing ? 0 : Math.abs(p[11]!.x - p[12]!.x)
    const issue = missing || (distance < 0.06 ? '请正对镜头，双肩入镜' : '')
    const wait = this.gate.update(!issue, at, p[11])
    if (issue || wait !== 0) {
      this.since = undefined
      this.index = 0
      return { ready: false, hint: issue || '保持自然 · ' + wait + ' 秒后开始', increment: 0 }
    }
    if (this.id !== 16) {
      const f = this.stretch.update(p, at, step)
      const increment = f.count - this.count
      this.count = f.count
      return { ready: f.valid, increment, hint: f.hint ?? '回到正中' }
    }
    const both = (fn: (w: Landmark, e: Landmark, s: Landmark) => boolean) =>
      [0, 1].every((i) => fn(p[15 + i]!, p[13 + i]!, p[11 + i]!))
    const rest = both((w, e, s) => w.y > s.y + 0.13 && e.y > s.y + 0.06)
    const out = (i: number) => Math.abs(p[15 + i]!.x - p[11 + i]!.x) / distance
    const wide = out(0) > 0.32 && out(1) > 0.32 && (p[15]!.x - p[16]!.x) * (p[11]!.x - p[12]!.x) > 0
    const pose = [
      rest,
      wide && both((w, e, s) => w.y < s.y - 0.13 && e.y < s.y - 0.035 && w.y < e.y),
      wide &&
        both((w, e, s) => Math.abs(w.y - s.y) < 0.095 && Math.abs(e.y - s.y) < 0.09) &&
        Math.min(out(0), out(1)) > 0.75,
      both((w, e, s) => e.y > s.y + 0.045 && w.y < s.y && w.y < e.y - 0.09),
      rest,
    ]
    let increment = 0
    if (!pose[this.index]) this.since = undefined
    else if (at - (this.since ??= at) >= 240) {
      this.since = undefined
      if (++this.index === 5) {
        this.index = 1
        increment = 1
      }
    }
    return {
      ready: true,
      increment,
      hint: [
        '先自然放下双臂',
        'Y · 斜上举双臂',
        'T · 向两侧平展',
        'W · 屈肘，双手朝上',
        '放下双臂，完成一组',
      ][this.index]!,
    }
  }
}
