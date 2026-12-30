import type { Landmark } from './posture'

export const regions = {
  posture: [0, 11, 12],
  reach: [11, 12, 13, 14, 15, 16],
  squat: [23, 24, 25, 26, 27, 28],
  'jumping-jack': [11, 12, 15, 16, 27, 28],
  shrug: [7, 8, 11, 12],
  spread: [11, 12, 13, 14],
  turn: [0, 11, 12],
} as const
const names: Record<number, string> = {
  0: '鼻尖',
  7: '左耳',
  8: '右耳',
  11: '左肩',
  12: '右肩',
  13: '左肘',
  14: '右肘',
  15: '左手腕',
  16: '右手腕',
  23: '左髋',
  24: '右髋',
  25: '左膝',
  26: '右膝',
  27: '左脚踝',
  28: '右脚踝',
  31: '左脚尖',
  32: '右脚尖',
}
export function visible(p: Landmark | undefined, threshold = 0.55): p is Landmark {
  return (
    !!p && (p.visibility ?? 0) >= threshold && p.x > 0.02 && p.x < 0.98 && p.y > 0.02 && p.y < 0.98
  )
}
export function missingPart(
  points: readonly Landmark[],
  required: readonly number[],
  threshold = 0.55,
) {
  const missing = required.filter((i) => !visible(points[i], threshold))
  if (!missing.length) return ''
  if (missing.length === required.length)
    return (
      '请调整位置，让' +
      (required.some((i) => i >= 23) ? '全身' : required.includes(15) ? '上半身和双手' : '头肩') +
      '入镜'
    )
  const first = missing[0]!
  const both = first % 2 === 1 && missing.includes(first + 1)
  const name = names[first] ?? '身体'
  return (
    (both ? '双' + name.slice(1) : name) +
    '未看清，' +
    (first >= 23 ? '请后退一点' : '请检查取景和遮挡')
  )
}

// Count down only on consecutive observations. Elapsed wall time alone is not evidence.
export class ReadyGate {
  private start?: number
  private last = -Infinity
  private anchor?: Landmark
  private armed = false
  update(ok: boolean, at: number, anchor?: Landmark) {
    const gap = at - this.last
    this.last = at
    if (gap > 750 || gap <= 0) this.reset()
    if (!ok) {
      this.start = undefined
      this.anchor = undefined
      if (at - this.seen > 550) this.armed = false
      return undefined
    }
    if (at - this.seen > 750) this.armed = false
    this.seen = at
    if (this.armed) return 0
    if (
      anchor &&
      (!this.anchor || Math.hypot(anchor.x - this.anchor.x, anchor.y - this.anchor.y) > 0.07)
    ) {
      this.start = at
      this.anchor = anchor
    }
    this.start ??= at
    const left = Math.max(0, Math.ceil((this.start + 3000 - at) / 1000))
    if (!left) this.armed = true
    return left
  }
  private seen = -Infinity
  reset() {
    this.armed = false
    this.start = undefined
    this.anchor = undefined
  }
}

// Smooth small jitter only. Never extrapolate missing joints or blend across a camera change.
export class LandmarkFilter {
  private previous: readonly Landmark[] = []
  private at = -Infinity
  update(points: readonly Landmark[], at: number) {
    const last = at > this.at && at - this.at < 350 ? this.previous : []
    this.at = at
    this.previous = points.map((p, i) => {
      const prev = last[i]
      if (!visible(p, 0.45) || !visible(prev, 0.45)) return p
      const weight = Math.hypot(p.x - prev.x, p.y - prev.y) < 0.035 ? 0.45 : 0.94
      return { ...p, x: prev.x + (p.x - prev.x) * weight, y: prev.y + (p.y - prev.y) * weight }
    })
    return this.previous
  }
}

export class FrameBudget {
  private cost = 0
  private frames = 0
  private reduced = false
  constructor(private base: number) {}
  get interval() {
    return Math.max(this.base, Math.min(320, this.cost * 1.65))
  }
  sample(ms: number) {
    this.cost = this.cost * 0.8 + ms * 0.2
    if (++this.frames < 24) return
    this.frames = 0
    if (!this.reduced && this.cost > 85) {
      this.reduced = true
      return 480
    }
    if (this.reduced && this.cost < 34) {
      this.reduced = false
      return 640
    }
  }
}
