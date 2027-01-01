import { missingPart, ReadyGate, regions } from './framing'
import type { Landmark } from './posture'
export const routines = [
  'lift',
  'seated',
  'bend',
  'march',
  'heel',
  'sideLift',
  'open',
  'alternate',
  'stretch',
  'lunge',
  'high',
  'step',
  'leaves',
  'fruit',
  'copy',
  'beat',
] as const
export type Routine = (typeof routines)[number]
export const lessons: Record<Routine, [string, string, string]> = {
  lift: ['坐姿抬臂', '图书馆', '双手从身体两侧举起，再回到肩下'],
  seated: ['双臂伸展', '图书馆', '坐稳后双臂向两侧展开，停一下再放下'],
  bend: ['轻柔侧伸', '图书馆', '上身轻轻向一侧倾斜，再回到中间'],
  march: ['原地踏步', '宿舍', '原地交替抬脚，每次落脚计一次'],
  heel: ['站姿提踵', '宿舍', '侧面站立，保持脚尖着地，缓慢抬起脚跟再放下'],
  sideLift: ['侧向抬腿', '宿舍', '正对镜头，向一侧轻抬腿再收回'],
  open: ['扩胸运动', '学习间歇', '屈臂靠近胸前，再向两侧展开并收回'],
  alternate: ['交替抬手', '学习间歇', '左右手轮流举过肩膀，再放回肩下'],
  stretch: ['坐姿伸展', '学习间歇', '坐姿双臂向上伸展，再放松落下'],
  lunge: ['弓步', '日常锻炼', '一脚向前迈步，保持舒适幅度，再收回'],
  high: ['原地高抬腿', '日常锻炼', '轮流抬膝，放下回位后换另一侧'],
  step: ['左右侧步', '日常锻炼', '跟随左右提示，向侧面迈步再并回'],
  leaves: ['水杉林采叶', '趣味挑战', '用提示侧的手触达叶子高度，再放下。每次回位换一片叶子'],
  fruit: ['和平园接果实', '趣味挑战', '左右移动肩膀对准果实，再回到画面中间'],
  copy: ['杉团模仿秀', '趣味挑战', '按杉团的示范举手、平展或单手触达，每次回位换动作'],
  beat: ['校园节奏操', '趣味挑战', '按节拍交替抬手、展开，亮起时做动作，再放下回位'],
}
export type Target = 'up' | 'wide' | 'left' | 'right'
export type StudioFrame = {
  hint: string
  count: number
  lost: boolean
  countdown?: number
  target: Target
  goal?: { x: number; y: number }
  active?: boolean
  ready?: boolean
}
const legs = [23, 24, 25, 26, 27, 28]
export function jointsFor(key: Routine): readonly number[] {
  if (key === 'heel') return []
  if (['march', 'high', 'sideLift', 'step', 'lunge'].includes(key)) return legs
  if (key === 'bend' || key === 'fruit') return [11, 12, 23, 24]
  return regions.reach
}
export function fullBody(key: Routine) {
  return key === 'heel' || jointsFor(key)[0]! >= 23
}
export const levels = ['轻松', '标准', '挑战'] as const
export type Level = (typeof levels)[number]
const sequence: readonly Target[] = ['up', 'left', 'wide', 'right']
export const actionWords: Record<Target, string> = {
  up: '双手举起',
  left: '左手',
  wide: '展开',
  right: '右手',
}
export function copySet(count: number, level: Level) {
  const size = levels.indexOf(level) + 1
  const start = Math.floor(count / size) * size
  return Array.from({ length: size }, (_, i) => sequence[(start + i) % sequence.length]!)
}
type Points = readonly Landmark[]
export class StudioTracker {
  private gate = new ReadyGate()
  private phase: 'base' | 'move' | 'return' = 'base'
  private since?: number
  private baseline?: { center: number; feet: number; hip: number; width: number }
  private last = -Infinity
  private left = Math.random() < 0.5
  constructor(
    readonly key: Routine,
    public count = 0,
    readonly level: Level = '标准',
  ) {}
  private reset() {
    this.phase = 'base'
    this.since = undefined
  }
  private target(): Target {
    switch (this.key) {
      case 'leaves':
      case 'fruit':
        return this.left ? 'left' : 'right'
      case 'step':
      case 'alternate':
      case 'march':
      case 'high':
      case 'bend':
      case 'sideLift':
        return this.count % 2 ? 'right' : 'left'
      case 'copy':
      case 'beat':
        return sequence[this.count % sequence.length]!
      case 'open':
      case 'seated':
        return 'wide'
      default:
        return 'up'
    }
  }
  update(p: Points, at: number, beat = true): StudioFrame {
    const key = this.key
    if (key === 'heel')
      return { hint: lessons.heel[2], count: this.count, target: 'up', lost: false }
    const target = this.target()
    const left = target === 'left'
    const dir = left ? '左' : '右'
    const base = { count: this.count, target }
    const ids = jointsFor(key)
    const problem = missingPart(p, ids)
    const anchor = p[ids[0]!]!
    const width = problem ? 0 : Math.abs(anchor.x - p[ids[1]!]!.x)
    const issue = problem || (width < 0.055 ? '请正对镜头，靠近一点' : '')
    const countdown = this.gate.update(!issue, at, anchor)
    if (at - this.last > 550 || at <= this.last) this.reset()
    this.last = at
    if (countdown !== 0) {
      this.reset()
      this.baseline = undefined
      this.startHip = undefined
      return {
        ...base,
        countdown,
        lost: !!issue,
        hint: issue || '自然回到起点 · ' + countdown + ' 秒后开始',
      }
    }
    const center = (anchor.x + p[ids[1]!]!.x) / 2
    const feet = fullBody(key) ? Math.abs(p[27]!.x - p[28]!.x) : 0
    const hip = key === 'bend' ? (p[23]!.x + p[24]!.x) / 2 : 0
    const ref = (this.baseline ??= { center, feet, hip, width })
    const side = left ? 1 : -1
    let rest: boolean,
      active: boolean,
      hint = lessons[key][2]
    let goal: StudioFrame['goal']
    if (key === 'fruit' || key === 'bend') {
      const distance =
        key === 'fruit'
          ? Math.max(
              0.06,
              Math.min(
                0.16,
                ref.width * (this.level === '轻松' ? 0.3 : this.level === '挑战' ? 0.65 : 0.5),
              ),
            )
          : ref.width * 0.18
      const shift = center - ref.center - (hip - ref.hip)
      rest = Math.abs(shift) < distance * 0.48
      active = shift * side > distance * 0.83
      hint = key === 'fruit' ? '向' + dir + '移，接住果实' : '轻轻向' + dir + '侧伸展'
      if (key === 'fruit') goal = { x: 1 - ref.center - side * distance, y: anchor.y }
    } else if (fullBody(key)) {
      const leg = left ? 27 : 28
      const raised = p[leg === 27 ? 28 : 27]!.y - p[leg]!.y
      const knees = p[leg === 27 ? 26 : 25]!.y - p[leg - 2]!.y
      const spread = feet - ref.feet
      const dy = Math.abs(p[27]!.y - p[28]!.y)
      rest = dy < 0.045 && spread < ref.width * 0.38 && Math.abs(knees) < 0.06
      if (key === 'lunge') {
        const drop = (p[23]!.y + p[24]!.y) / 2
        this.startHip ??= drop
        active = drop - this.startHip > 0.04 && (dy > 0.038 || spread > ref.width * 0.55)
        rest = rest && drop - this.startHip < 0.025
      } else if (key === 'step') {
        active = spread > ref.width * 0.7 && (center - ref.center) * side > 0.01
        hint = '向' + dir + '侧迈步，再并回'
      } else if (key === 'sideLift') {
        active = raised > 0.05 && spread > ref.width * 0.5
        hint = '向侧面轻抬' + dir + '腿'
      } else {
        active = raised > 0.05 && knees > (key === 'high' ? 0.105 : 0.025)
        hint = key === 'high' ? '抬起' + dir + '膝' : '抬起' + dir + '脚踏步'
      }
    } else {
      const l = p[15]!,
        r = p[16]!,
        a = p[11]!,
        b = p[12]!
      const down = l.y > a.y + 0.045 && r.y > b.y + 0.045
      rest = key === 'open' ? Math.abs(l.x - r.x) < width : down
      const high = key === 'stretch' ? 0.14 : 0.055
      const open =
        Math.abs(l.x - r.x) > width * 1.75 &&
        Math.abs(l.y - a.y) < 0.12 &&
        Math.abs(r.y - b.y) < 0.12
      active =
        target === 'wide'
          ? open
          : target === 'up'
            ? l.y < a.y - high && r.y < b.y - high
            : left
              ? l.y < a.y - high && r.y > b.y
              : r.y < b.y - high && l.y > a.y
      if (key === 'leaves' || key === 'alternate' || key === 'copy' || key === 'beat') {
        hint = target === 'up' ? '双手举起' : target === 'wide' ? '双臂展开' : '举起' + dir + '手'
        if (key === 'leaves') {
          const shoulder = left ? a : b
          const rise =
            this.level === '轻松'
              ? 0.26
              : this.level === '标准'
                ? 0.38
                : [0.31, 0.48, 0.4][this.count % 3]!
          const y = Math.max(0.08, shoulder.y - width * rise)
          goal = { x: 1 - shoulder.x, y }
          active = active && (left ? l : r).y <= y
        }
      }
    }
    if (active) rest = false
    const returning = this.phase === 'return'
    const met = this.phase === 'base' ? rest : returning ? rest : active && (key !== 'beat' || beat)
    if (!met) this.since = undefined
    else if (at - (this.since ??= at) >= 140) {
      this.since = undefined
      if (returning) {
        this.count++
        if (this.level === '标准') this.left = !this.left
        if (this.level === '挑战') this.left = Math.random() < 0.5
        this.phase = 'move'
      } else this.phase = this.phase === 'base' ? 'move' : 'return'
    }
    const waiting = this.phase === 'base'
    return {
      count: this.count,
      target,
      lost: false,
      ready: true,
      goal,
      active: this.phase === 'return',
      hint: waiting
        ? '回到起点，稍停一下'
        : this.phase === 'return'
          ? '已触达 · 回到起点完成一次'
          : key === 'beat' && !beat
            ? '等下一拍 · ' + hint
            : hint,
    }
  }
  private startHip?: number
}

export type Gesture = 'start' | 'pause' | 'next' | 'chat'
export class GestureControl {
  private candidate?: Gesture
  private since = 0
  private last = -Infinity
  private locked = false
  private wave: number[] = []
  private side = 0
  update(p: Points, at: number, training: boolean) {
    if (at - this.last > 500 || at <= this.last) {
      this.candidate = undefined
      this.wave = []
      this.side = 0
    }
    this.last = at
    if (missingPart(p, regions.reach)) {
      this.candidate = undefined
      this.wave = []
      return
    }
    const l = p[15]!,
      r = p[16]!,
      a = p[11]!,
      b = p[12]!
    const width = Math.abs(a.x - b.x)
    if (width < 0.055) {
      this.candidate = undefined
      this.wave = []
      return
    }
    const crossed =
      (l.x - r.x) * (a.x - b.x) < 0 && Math.abs(l.y - r.y) < 0.1 && Math.abs(l.y - a.y) < 0.2
    const up = l.y < a.y - 0.08 && r.y < b.y - 0.08
    const together = up && Math.abs(l.x - r.x) < width * 0.38
    const side = Math.sign((r.x - b.x) / width)
    if (r.y > b.y || up || training) this.wave = []
    if (
      !training &&
      !up &&
      r.y < b.y - 0.08 &&
      Math.abs(r.x - b.x) > width * 0.22 &&
      side !== this.side
    ) {
      this.side = side
      this.wave.push(at)
    }
    this.wave = this.wave.filter((time) => at - time < 1650)
    const candidate: Gesture | undefined = together
      ? 'chat'
      : training
        ? crossed
          ? 'pause'
          : undefined
        : up
          ? 'start'
          : this.wave.length >= 4
            ? 'next'
            : undefined
    if (!candidate) {
      if (l.y > a.y && r.y > b.y) this.locked = false
      this.candidate = undefined
      return
    }
    if (this.locked) return
    if (candidate !== this.candidate) {
      this.since = at
      this.candidate = candidate
    }
    const remaining = (candidate === 'next' ? 300 : 1400) - (at - this.since)
    if (remaining <= 0) {
      this.locked = true
      this.wave = []
    }
    return { candidate, confirmed: remaining <= 0 }
  }
}
