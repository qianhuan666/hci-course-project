import type { Landmark } from './posture'
type XY = { x: number; y: number }
export type Arm = { shoulder: XY; elbow: XY; wrist: XY }
export type Pose = { left: Arm; right: Arm }
export function arm(shoulder: XY, upper: number, lower: number): Arm {
  const at = (p: XY, theta: number, len: number) => ({
    x: p.x + Math.cos(theta) * len,
    y: p.y + Math.sin(theta) * len,
  })
  const elbow = at(shoulder, upper, 41)
  return { shoulder, elbow, wrist: at(elbow, lower, 39) }
}
export function sample(angle: number): Pose {
  const up = (angle * Math.PI) / 180
  return {
    left: arm({ x: 40, y: 137 }, Math.PI - up, Math.PI - up + 0.3),
    right: arm({ x: 180, y: 137 }, up, up - 0.3),
  }
}
export function mirrorPose(points: readonly Landmark[], aspect: number): Pose | undefined {
  const joints = [11, 12, 13, 14, 15, 16].map((i) => points[i])
  if (
    !(aspect > 0 && Number.isFinite(aspect)) ||
    joints.some(
      (p) => !p || !(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && (p.visibility ?? 1) >= 0.55),
    )
  )
    return
  const map = (i: number) => ({ x: (1 - points[i]!.x) * aspect, y: points[i]!.y })
  const angle = (p: XY, q: XY) => Math.atan2(q.y - p.y, q.x - p.x)
  const one = (i: number, x: number) => {
    const s = map(i),
      e = map(i + 2),
      w = map(i + 4)
    if (Math.hypot(s.x - e.x, s.y - e.y) < 0.018 || Math.hypot(w.x - e.x, w.y - e.y) < 0.018) return
    return arm(
      { x, y: 137 + Math.max(-14, Math.min(14, (s.y - map(i === 11 ? 12 : 11).y) * 120)) },
      angle(s, e),
      angle(e, w),
    )
  }
  const a = map(11).x < map(12).x ? 11 : 12
  if (Math.abs(map(11).x - map(12).x) < 0.06) return
  const left = one(a, 40),
    right = one(a === 11 ? 12 : 11, 180)
  if (left && right) return { left, right }
}
