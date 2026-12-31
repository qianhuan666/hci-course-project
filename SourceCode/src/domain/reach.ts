import { ReadyGate } from './framing'
export type Side = 'left' | 'right'
export type Round = { pauseSec: 1 | 3; offset: number }
type Point = { x: number; y: number; visibility?: number }
type Stage = 'lower' | 'countdown' | 'base' | 'lift' | 'return' | 'practiced' | 'rest'
export type ReachView = {
  hint?: string
  stage: Stage
  lost: boolean
  count: number
  remaining: number
  side: Side
  wrist?: { x: number; y: number }
  target?: number
  completed?: boolean
  practicing: boolean
  correction?: 'otherHand' | 'crossed'
}

function visible(p: Point | undefined): p is Point {
  return (
    !!p && (p.visibility ?? 0) >= 0.55 && p.x > 0.015 && p.x < 0.985 && p.y > 0.015 && p.y < 0.985
  )
}

type Heights = [number, number]
function median(samples: Heights[], index: number) {
  const values = samples.map((row) => row[index]!).sort((a, b) => a - b)
  return values[Math.floor(values.length / 2)]!
}

// Indices 11–16 are shoulders, elbows and wrists. Calibrate each wrist
// against its own shoulder, keeping both samples from the same frame.
export class ReachTracker {
  private stage: Stage = 'lower'
  private low: Heights = [0, 0]
  private gate = new ReadyGate()
  private anchor?: Point
  private last = -Infinity
  private since: number | undefined
  private samples: Heights[] = []
  private lost = true
  private count = 0
  private lastRep = -Infinity
  constructor(
    private side: Side,
    private round?: Round,
    private practicing = false,
  ) {}
  private enter(next: Stage) {
    this.stage = next
    this.since = undefined
    this.samples = []
    this.anchor = undefined
  }
  private hold(values: Heights, at: number, valid: boolean, duration = 200) {
    if (!valid) {
      this.enter(this.stage)
      return false
    }
    this.since ??= at
    this.samples.push(values)
    if (at - this.since < duration || this.samples.length < 3) return false
    for (const index of this.round ? [0, 1] : [this.side === 'left' ? 0 : 1]) {
      const positions = this.samples.map((row) => row[index]!)
      if (Math.max(...positions) - Math.min(...positions) > 0.085) {
        this.samples = [values]
        this.since = at
        return false
      }
    }
    return true
  }
  restart(practice = false) {
    if (this.stage !== 'practiced' || this.lost) return
    this.practicing = practice
    this.gate.reset()
    this.enter('lower')
  }
  slow() {
    if (this.round) this.round = { ...this.round, pauseSec: 3 }
  }
  private resetPosition() {
    switch (this.stage) {
      case 'countdown':
        this.gate.reset()
        this.enter('lower')
        break
      case 'lift':
      case 'return':
        this.enter('base')
        break
      default:
        this.enter(this.stage)
    }
  }
  update(points: readonly Point[], at: number): ReachView {
    const side = this.round ? ((this.round.offset + this.count) % 2 ? 'right' : 'left') : this.side
    const i = side === 'left' ? 0 : 1
    const left = points[15],
      right = points[16],
      ls = points[11],
      rs = points[12]
    if (at - this.last > 750 || at <= this.last) this.resetPosition()
    this.last = at
    if (
      !visible(ls) ||
      !visible(rs) ||
      !visible(left) ||
      !visible(right) ||
      !visible(points[13]) ||
      !visible(points[14])
    ) {
      this.lost = true
      this.resetPosition()
      return {
        stage: this.stage,
        side,
        count: this.count,
        lost: true,
        remaining: 0,
        practicing: this.practicing,
      }
    }
    this.lost = false
    const heights: Heights = [ls.y - left.y, rs.y - right.y]
    const both = (check: (index: 0 | 1) => boolean) =>
      this.round ? check(0) && check(1) : check(i)
    // Use each relaxed wrist as the return point. The target is just above
    // its own shoulder, so getting ready never requires a trial repetition.
    const lift = Math.min(0.09, Math.abs(ls.x - rs.x) * 0.2, Math.max(0.02, (i ? rs : ls).y - 0.05))
    const down = (k: 0 | 1) => heights[k] <= this.low[k] + 0.25 * (lift - this.low[k])
    let remaining = 0
    const wrist = i ? right : left
    // The preview is mirrored. Only the highlighted half of the screen is active.
    const onSide = side === 'left' ? wrist.x > 0.5 : wrist.x < 0.5
    const restUntil = this.lastRep + (this.round?.pauseSec ?? 0) * 1000
    switch (this.stage) {
      case 'lower':
      case 'countdown': {
        const relaxed = heights.every((h) => h < -0.06)
        const first = this.samples[0]
        const stable = !first || heights.every((h, k) => Math.abs(h - first[k]!) < 0.085)
        const still = !this.anchor || Math.hypot(ls.x - this.anchor.x, ls.y - this.anchor.y) <= 0.07
        const leftSec = this.gate.update(relaxed && stable && still, at)
        if (leftSec === undefined) {
          this.enter('lower')
          break
        }
        this.anchor ??= ls
        this.stage = 'countdown'
        this.samples.push(heights)
        remaining = leftSec
        if (leftSec === 0) {
          this.low = [median(this.samples, 0), median(this.samples, 1)]
          this.enter('lift')
        }
        break
      }
      case 'rest':
        if (at >= restUntil) this.enter('base')
        break
      case 'base':
        if (this.hold(heights, at, both(down))) this.enter('lift')
        break
      case 'lift':
        if (
          this.hold(heights, at, heights[i] >= lift && (!this.round || (onSide && down(i ? 0 : 1))))
        )
          this.enter('return')
        break
      case 'return':
        if (this.hold(heights, at, both(down))) {
          if (this.practicing) this.enter('practiced')
          else {
            this.count++
            this.lastRep = at
            this.enter(this.round ? 'rest' : 'lift')
          }
        }
        break
    }
    const resting = this.stage === 'rest'
    return {
      stage: this.stage,
      side,
      lost: false,
      count: this.count,
      practicing: this.practicing,
      correction:
        this.round && this.stage === 'lift'
          ? !down(i ? 0 : 1)
            ? 'otherHand'
            : !onSide
              ? 'crossed'
              : undefined
          : undefined,
      completed: (resting || this.stage === 'lift') && at - this.lastRep < 700,
      wrist: resting ? undefined : { x: 1 - wrist.x, y: wrist.y },
      target:
        resting || this.stage === 'lower' || this.stage === 'countdown'
          ? undefined
          : (i ? rs : ls).y - lift,
      remaining:
        this.stage === 'countdown'
          ? remaining
          : resting
            ? Math.ceil((this.lastRep + (this.round?.pauseSec ?? 0) * 1000 - at) / 1000)
            : 0,
    }
  }
}
