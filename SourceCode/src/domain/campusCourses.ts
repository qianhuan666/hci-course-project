import { part, paths, type Module, type Part } from './campusSession'

export const movements = [
  ['自然放松', '双手放松，自然呼吸。'],
  ['耸肩再放松', '双肩轻轻抬起，再缓缓落下。'],
  ['双臂展开', '双臂向两侧展开至舒适位置，再放回身侧。'],
  ['左右转头', '缓慢看向一侧，回到正中，再换另一侧。'],
  ['轻柔侧倾', '肩膀放松，头轻轻向一侧倾斜，回正再换侧。'],
  ['轻柔低头', '轻轻低头，再回到自然平视。'],
  ['下巴回收', '保持平视，下巴轻轻向后收，再放松。'],
  ['交替耸肩', '轻抬一侧肩膀，放松后换另一侧。'],
  ['双肩向后绕环', '双肩小幅向后绕动，再回到放松位。'],
  ['交叉抱肩', '双手轻抱对侧肩膀，松开，手臂回位。'],
  ['W 型扩胸', '双肘弯曲，向外轻轻打开，再放松收回。'],
  ['双臂上举', '双臂向上舒展，再轻轻放回。'],
  ['坐姿转体', '坐稳，缓缓转动上身，回到正中再换侧。'],
  ['交替上举', '左手向上伸展，放下后换右手。'],
  ['单臂侧伸', '单臂举起，轻轻向另一侧伸展，回正再换侧。'],
  ['前合外开', '双臂在胸前合拢，向两侧打开，再收回。'],
  ['Y-T-W 舒展', '双臂斜上举成 Y，平展成 T，屈肘成 W，再放松。'],
  ['原地踏步', '原地交替抬脚、落地，按自己的节奏来。'],
  ['左右侧步', '向一侧轻迈一步，回到中间再换另一侧。'],
  ['坐姿伸展', '坐稳后抬起双臂，轻轻向上伸展。'],
] as const
export const courses = [
  { id: 'quick', name: '快速放松', min: 1, ids: [1, 2, 3] },
  { id: 'desk', name: '图书馆静音', min: 3, ids: [1, 8, 6, 9, 3] },
  { id: 'daily', name: '日常肩颈', min: 5, ids: [1, 7, 2, 10, 9, 3, 4, 8] },
  { id: 'back', name: '胸背协调', min: 6, ids: [1, 8, 2, 10, 15, 13, 11, 16, 9] },
  {
    id: 'snow',
    name: '雪落南理之旅',
    min: 10,
    ids: [1, 7, 4, 2, 13, 14, 10, 9, 15, 11, 16, 12, 0],
  },
  { id: 'bed', name: '睡前轻柔', min: 3, ids: [1, 8, 9, 6] },
]
export type Options = {
  destination?: boolean
  excluded?: number[]
  course: string
  minutes: number
  cycle: number
  spot: number
  route: string
  seated: boolean
  small: boolean
}
export function defaults(type: Module, params: URLSearchParams): Options {
  const minutes = Number(params.get('minutes'))
  return {
    minutes:
      type === 'breathe' ? 0 : [1, 3, 5].includes(minutes) ? minutes : type === 'wake' ? 1 : 3,
    course: courses.find((c) => c.id === params.get('course'))?.id ?? 'quick',
    cycle: 7,
    spot: params.get('scene') === 'cedar' ? 1 : 2,
    route: params.get('route') ?? 'lake',
    seated: type !== 'walk',
    small: false,
  }
}
const wakes: Record<number, number[][]> = {
  1: [
    [1, 15],
    [13, 20],
    [19, 15],
    [0, 10],
  ],
  3: [
    [1, 30],
    [11, 40],
    [15, 40],
    [14, 40],
    [0, 30],
  ],
  5: [
    [8, 40],
    [13, 50],
    [17, 60],
    [18, 50],
    [15, 50],
    [19, 30],
    [0, 20],
  ],
}
export function fit(id: number, o: Options) {
  if (o.small && [2, 10, 14, 15, 16, 18].includes(id)) return id % 2 ? 9 : 7
  if (o.seated && id === 17) return 13
  if (o.seated && id === 18) return 4
  if (!o.seated && id === 12) return 10
  if (!o.seated && id === 19) return 11
  return id
}
export function exercise(id: number, sec: number, spot: number, o: Options): Part {
  const initial = fit(id, o)
  const key = o.excluded?.includes(initial)
    ? ([1, 8, 6, 9, 0].find((i) => !o.excluded?.includes(i)) ?? 0)
    : initial
  return { ...part(movements[key]![0], sec, spot), move: key }
}
export function coursePlan(type: Module, o: Options) {
  const route = paths.find((r) => r.id === o.route) ?? paths[0]!
  const course = courses.find((c) => c.id === o.course) ?? courses[0]!
  const sec = o.minutes * 60
  if (type === 'walk') return [part(route.name, o.destination ? 3600 : sec || 180, 2)]
  if (type === 'breathe') {
    if (!o.cycle) return [part('自然呼吸', sec || 60, o.spot)]
    return Array.from({ length: sec ? Math.floor(sec / o.cycle) : 5 }, () =>
      part('跟随呼吸', o.cycle, o.spot),
    )
  }
  if (type === 'wake')
    return wakes[o.minutes]!.map(([id, t], i, a) =>
      exercise(id!, t!, Math.round((i * 4) / (a.length - 1)), o),
    )
  const size = course.ids.length
  return course.ids.map((id, i) =>
    exercise(
      id,
      Math.floor(((i + 1) * course.min * 60) / size) - Math.floor((i * course.min * 60) / size),
      course.id === 'snow' ? Math.floor(i / 3) : course.id === 'desk' ? 4 : i % 5,
      o,
    ),
  )
}
export function finishRounds(r: import('./campusSession').Run) {
  if (r.data.module !== 'breathe' || !r.data.cycle) return r
  const p = r.data.segments[r.index]!
  if (!p.ms || p.result === 'done') return r
  let rest = p.ms
  while (rest > 0 && r.spans.length) {
    const s = r.spans.at(-1)!
    const take = Math.min(s.end - s.start, rest)
    rest -= take
    s.end -= take
    if (s.start === s.end) r.spans.pop()
  }
  p.ms = 0
  p.result = 'skipped'
  return r
}
