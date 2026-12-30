import { visible } from './framing'
import type { Landmark } from './posture'

export type VideoExercise = 'squat' | 'jumping-jack'

export type ExercisePose = {
  phase: 'start' | 'ready' | 'active'
  count: number
  valid: boolean
  countdown?: number
  hint?: string
}

function angleAt(a: Landmark, b: Landmark, c: Landmark, aspect: number) {
  const abx = (a.x - b.x) * aspect
  const aby = a.y - b.y
  const cbx = (c.x - b.x) * aspect
  const cby = c.y - b.y
  const denominator = Math.hypot(abx, aby) * Math.hypot(cbx, cby)
  if (!denominator) return 0
  const cosine = Math.max(-1, Math.min(1, (abx * cbx + aby * cby) / denominator))
  return (Math.acos(cosine) * 180) / Math.PI
}

export class ExerciseRepTracker {
  count = 0
  private phase: 'start' | 'ready' | 'active' = 'start'
  private since?: number
  private standing = 170
  private restingWidth?: number
  private lastGood = -Infinity
  private obscured = false
  calibrate(points: readonly Landmark[], aspect: number) {
    if (this.exercise === 'squat') {
      const knee = this.squat(points, aspect)?.knee
      if (knee && knee > 145) this.standing = knee
      return !!knee && knee > 145
    }
    const shape = this.jumpingJack(points)
    if (!shape?.resting) return false
    this.restingWidth = shape.width
    return true
  }
  restart() {
    this.resetPhase()
    this.restingWidth = undefined
    this.standing = 170
  }
  private activeAt = 0
  private lastAt = -Infinity

  constructor(private readonly exercise: VideoExercise) {}

  update(points: readonly Landmark[], at: number, aspect = 4 / 3): ExercisePose {
    if (at <= this.lastAt || at - this.lastAt > 1500) this.resetPhase()
    this.lastAt = at
    const pose = this.exercise === 'squat' ? this.squat(points, aspect) : this.jumpingJack(points)
    if (!pose) {
      this.obscured = true
      this.since = undefined
      if (at - this.lastGood > 180) this.resetPhase()
      return { phase: this.phase, count: this.count, valid: false }
    }

    // A brief occlusion can preserve a held pose, never an unseen transition.
    if (
      this.obscured &&
      (at - this.lastGood > 300 || (this.phase === 'active' ? !pose.active : !pose.resting))
    )
      this.resetPhase()
    this.obscured = false
    this.lastGood = at
    const { active, resting } = pose
    if (this.phase === 'start') {
      if (this.hold(resting, at)) {
        this.phase = 'ready'
        this.since = undefined
      }
    } else if (this.phase === 'ready') {
      if (this.hold(active, at)) {
        this.phase = 'active'
        this.activeAt = at
        this.since = undefined
      }
    } else if (this.hold(resting, at) && at - this.activeAt >= 250) {
      this.count += 1
      this.phase = 'ready'
      this.since = undefined
    }
    return {
      phase: this.phase,
      count: this.count,
      valid: true,
      hint: 'hint' in pose ? pose.hint : undefined,
    }
  }

  private squat(points: readonly Landmark[], aspect: number) {
    const required = [23, 24, 25, 26, 27, 28]
    if (!required.every((index) => visible(points[index]))) return
    const left = angleAt(points[23]!, points[25]!, points[27]!, aspect)
    const right = angleAt(points[24]!, points[26]!, points[28]!, aspect)
    const knee = (left + right) / 2
    return {
      knee,
      active: knee < Math.max(106, this.standing - 55),
      resting: knee > this.standing - 18,
    }
  }

  private jumpingJack(points: readonly Landmark[]) {
    const required = [11, 12, 15, 16, 27, 28]
    if (!required.every((index) => visible(points[index]))) return
    const shoulderWidth = Math.abs(points[11]!.x - points[12]!.x)
    if (shoulderWidth < 0.08) return
    const ankleWidth = Math.abs(points[27]!.x - points[28]!.x)
    const armsRaised = points[15]!.y < points[11]!.y - 0.08 && points[16]!.y < points[12]!.y - 0.08
    const width = ankleWidth / shoulderWidth
    const legsApart = width > Math.max(1.35, (this.restingWidth ?? 0.8) + 0.55)
    const armsDown = points[15]!.y > points[11]!.y - 0.02 && points[16]!.y > points[12]!.y - 0.02
    const legsTogether = width < Math.min(1.2, (this.restingWidth ?? 0.8) + 0.4)
    const hint =
      armsRaised && legsTogether
        ? '已抬手，双脚还未分开'
        : armsDown && legsApart
          ? '双脚已分开，双手还未抬起'
          : undefined
    return { width, hint, active: armsRaised && legsApart, resting: armsDown && legsTogether }
  }

  private hold(condition: boolean, at: number) {
    if (!condition) {
      this.since = undefined
      return false
    }
    this.since ??= at
    return at - this.since >= 120
  }

  private resetPhase() {
    this.phase = 'start'
    this.since = undefined
  }
}
