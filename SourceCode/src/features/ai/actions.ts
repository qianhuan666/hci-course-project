import { actionLabels, stepsSchema, type HealthAction } from '../../domain/wellbeing'
type Kind = HealthAction['kind']
const types: Record<string, Kind> = {
  学习: 'study',
  专注: 'study',
  复习: 'study',
  自习: 'study',
  休息: 'break',
  离屏短休: 'break',
  短休: 'break',
  走路: 'walk',
  走走: 'walk',
  散步: 'walk',
  步行: 'walk',
  跑步: 'run',
  慢跑: 'run',
  午睡: 'nap',
  午休: 'nap',
  小睡: 'nap',
}
const names = Object.keys(types).join('|')
export function amount(s: string): number {
  const digits = '零一二三四五六七八九'
  if (/^\d+$/.test(s)) return Number(s)
  if (s === '两') return 2
  if (s === '半') return 0.5
  const parts = s.split('十')
  if (parts.length === 1) return digits.indexOf(s)
  if (parts.length !== 2 || parts.some((p) => p.length > 1)) return NaN
  return (parts[0] ? digits.indexOf(parts[0]) : 1) * 10 + (parts[1] ? digits.indexOf(parts[1]) : 0)
}
// Match immediate, explicit requests only. Model text never reaches this parser.
function one(text: string): HealthAction | undefined {
  const body = text
    .replace(/个小时/g, '小时')
    .replace(/\s+(?=的?学习|的?休息|分钟|小时|的?步行|午休|短休)/g, '')
    .trim()
    .replace(/[。！!]+$/, '')
    .replace(
      /^(?:请|帮我|给我|我想要?|我要|现在|先|开始|来一段|安排|开启|计时|一下|去|，|,|\s)+/,
      '',
    )
  const unit = /([0-9一二两三四五六七八九十半]+)(分钟|分|小时)/g
  const times = [...body.matchAll(unit)]
  if (times.length !== 1) return
  const t = times[0]!
  const minutes = amount(t[1]!) * (t[2] === '小时' ? 60 : 1)
  const rest = body
    .replace(t[0], '')
    .replace(/^的/, '')
    .replace(/(?:计时|一下|吧|的)$/, '')
    .trim()
  const verb = new RegExp('^(' + names + ')').exec(rest)?.[1]
  if (!verb || !Number.isInteger(minutes) || minutes < 1 || minutes > 180) return
  const kind = types[verb]!
  const suffix = rest.slice(verb.length).trim().replace(/^学习/, '').trim()
  if ((kind !== 'study' && suffix) || /[，。,.！？?！:：]/.test(suffix) || suffix.length > 60)
    return
  return { kind, minutes, title: suffix || actionLabels[kind] }
}
export function parseActions(question: string) {
  const q = question.normalize('NFKC').trim()
  if (
    /不要|不想|取消|什么|如何|好处|了|可以|应该|需要|多久|几次|多长|多少|怎么样|[分钟]后|[分钟]前|[分钟]就|[分钟]会|[分钟]能|\d+秒|负|[-+]\d|停止|结束|已经|刚才|之前|之后|以后|明天|昨天|早上|晚上|下午|将来|[点时]钟|\d[:点]|提醒我|加上|吗|能否|建议|查询|[?？]|\d[.-]\d/.test(
      q,
    )
  )
    return
  const steps = q.split(/(?:[，,]?然后|[，,]?再|[，,]接着|[，,])/).map(one)
  if (!steps.length || steps.some((a) => !a)) return
  const parsed = stepsSchema.safeParse(steps)
  if (parsed.success && totalMinutes(parsed.data) <= 360) return parsed.data
}
export const totalMinutes = (items: HealthAction[]) => items.reduce((n, a) => n + a.minutes, 0)
export function readSteps(text: string, budget: number) {
  try {
    const json = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''))
    const parsed = stepsSchema.safeParse(json)
    if (parsed.success && totalMinutes(parsed.data) <= budget) return parsed.data
  } catch {
    /* Non-JSON replies are never actions. */
  }
}
export function localPlan(goal: string, budget: number, interval: number): HealthAction[] {
  const result: HealthAction[] = []
  function add(kind: Kind, minutes: number, title = actionLabels[kind]) {
    if (minutes > 0) result.push({ kind, minutes, title })
  }
  const rest = /休息|放松|午睡|午休/.test(goal)
  const move = /运动|步行|跑步|散步|活动|走走/.test(goal)
  const focus = (!move && !rest) || /学习|复习|专注|作业|阅读|考试/.test(goal)
  let left = budget
  for (let i = 0; i < 3 && left > 0; i++) {
    const slice = Math.min(
      left,
      Math.min(180, Math.max(Math.ceil(left / (3 - i)), focus ? Math.floor(interval) + 5 : 45)),
    )
    const gap = slice >= 10 ? Math.min(5, Math.floor(slice / 5)) : 0
    if (focus) add('study', slice - gap, goal)
    else if (move) add(/跑步/.test(goal) ? 'run' : 'walk', slice - gap, goal)
    else add(/午睡|午休/.test(goal) && !i ? 'nap' : 'break', slice, goal)
    if (focus || move) add(focus && move ? 'walk' : 'break', gap)
    left -= slice
  }
  return result
}
