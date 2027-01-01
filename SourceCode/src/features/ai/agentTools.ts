import { z } from 'zod'
import { amount, parseActions } from './actions'
import { actionSchema, type HealthAction } from '../../domain/wellbeing'
import { memoryInput, type MemoryInput } from '../../domain/agent'
import { campusTime, dayKey, localInput } from '../../domain/time'
import type { Period } from './summary'
import { dayMs, startOfWeek } from '../../domain/selectors/progress'
export const sports = { ball: '球类', run: '跑步', walk: '步行', other: '自由运动' }
export const sportArgs = z
  .object({
    kind: z.enum(['ball', 'run', 'walk', 'other']),
    name: z.string().trim().max(60),
    minutes: z.number().int().min(1).max(1440),
  })
  .strict()
export const sportSchema = sportArgs.extend({ end: z.iso.datetime({ local: true, precision: -1 }) })
export type SportDraft = z.infer<typeof sportSchema>
export type Draft =
  | { type: 'sport'; value: SportDraft }
  | { type: 'timer'; value: HealthAction }
  | { type: 'memory'; value: MemoryInput[] }
export type Support =
  'rest' | 'shoulder' | 'move' | 'mood' | 'listen' | 'sleep' | 'eyes' | 'play' | 'seated'
export const quietReply = '好，我会安静陪着你。想说时再来。'
export const supportText: Record<Support, string> = {
  rest: '听起来你有点累。可以先离开屏幕休息一会儿，也可以把这段时间留空。',
  play: '想来点趣味互动？可以先看杉团示范，想停就停。',
  seated: '坐了一段时间，可以换个姿势，试试短时舒展。',
  shoulder: '肩颈有点紧吗？如果想动一动，可以试试肩颈放松，跟做时可以随时停下。',
  move: '想出去走走，还是在原地放松一下肩颈？',
  mood: '我在听。你想说说发生了什么，还是先安静一会儿？',
  listen: '我在这里，愿意听你慢慢说。不需要安排任务。',
  sleep: '昨晚没休息好吗？想补记睡眠，还是留一点时间午休？',
  eyes: '先放下屏幕一会儿怎么样？可以只休息，不用完成任务。',
}
function supportFor(q: string): Support | undefined {
  if (/只想聊|只想坐|想安静|想静静|不舒服|不想做|不想动/.test(q)) return 'listen'
  if (/压力(?:有点|好|很|太|挺|特别)?大|有点压力|心情|紧张|焦虑|难过|低落|心烦|烦躁/.test(q))
    return 'mood'
  if (/肩膀|肩颈|脖子|颈部/.test(q)) return 'shoulder'
  if (/眼睛|眼累|眼疲劳|用眼/.test(q)) return 'eyes'
  if (/没睡好|睡不好|睡眠不足|想午睡|想午休|没睡够/.test(q)) return 'sleep'
  if (/好累|累了|疲惫|有点累|很累|疲劳|困了|有点困|想休息/.test(q)) return 'rest'
  if (/不想玩|不想运动|别推荐/.test(q)) return 'listen'
  if (/久坐|坐太久|坐久了|坐得太久/.test(q)) return 'seated'
  if (/趣味体感|体感游戏|想玩|模仿秀|想互动/.test(q)) return 'play'
  if (/想运动|轻松活动|想活动|动一动|想要?(?:出去|出门|去)?(?:走一?走|散散?步)/.test(q))
    return 'move'
}
export type Intent =
  | { type: 'support'; need: Support }
  | Draft
  | { type: 'records'; period: Period }
  | { type: 'schedule' }
  | { type: 'daily'; page: 'new' | 'shift' | 'review' }
  | { type: 'reply'; text: string }
  | { type: 'steps'; steps: HealthAction[] }
  | { type: 'cancel' }
const schemas = {
  start_timer: actionSchema,
  record_sport: sportArgs,
  query_records: z.object({ days: z.number().int().min(1).max(30) }).strict(),
  query_schedule: z.object({}).strict(),
  suggest_memory: memoryInput,
}
const descriptions: Record<keyof typeof schemas, string> = {
  start_timer: '按明确指令立即开始计时，仅提议草稿，minutes 为分钟',
  record_sport: '用户刚刚完成的运动补记，截止现在。羽毛球等用 ball，name 填项目，minutes 为分钟',
  query_records: '在本机查询截至今天的健康统计，days 为天数',
  query_schedule: '在本机查看下一节课与可用空档',
  suggest_memory: '提取用户明确的个人偏好，需本人确认，不推断疾病或身份',
}
export const functions = Object.entries(schemas).map(([name, schema]) => {
  const json = z.toJSONSchema(schema, { target: 'draft-7' })
  delete json.$schema
  return {
    type: 'function',
    function: {
      name,
      description: descriptions[name as keyof typeof descriptions],
      parameters: json,
    },
  }
})
const invalid = '无法核对这项操作，没有执行。请换个说法或手动填写。'
export function decodeCall(raw: string, now: number): Intent {
  try {
    const envelope = z
      .union([
        z.object({ answer: z.string().min(1).max(1600) }).strict(),
        z
          .object({
            call: z.object({ name: z.string(), arguments: z.string().max(4000) }).strict(),
          })
          .strict(),
      ])
      .parse(JSON.parse(raw))
    if ('answer' in envelope) return { type: 'reply', text: envelope.answer }
    const args: unknown = JSON.parse(envelope.call.arguments)
    switch (envelope.call.name) {
      case 'start_timer':
        return { type: 'timer', value: schemas.start_timer.parse(args) }
      case 'record_sport':
        return { type: 'sport', value: { ...sportArgs.parse(args), end: localInput(now) } }
      case 'suggest_memory':
        return { type: 'memory', value: [memoryInput.parse(args)] }
      case 'query_records':
        return {
          type: 'records',
          period: { end: now, length: schemas.query_records.parse(args).days },
        }
      case 'query_schedule':
        schemas.query_schedule.parse(args)
        return { type: 'schedule' }
    }
  } catch {
    /* Invalid arguments never reach the business layer. */
  }
  throw new Error(invalid)
}
export function queryPeriod(text: string, now: number): Period | undefined {
  if (
    !/(学|运动|睡|跑|间歇|休息|记录)/.test(text) ||
    !/(多久|多长|几次|多少|时长|几小时|查.{0,6}记录|查一下)/.test(text) ||
    /计划|建议|帮我安排/.test(text)
  )
    return
  const today = campusTime(dayKey(now) + 'T00:00')
  if (/上周/.test(text)) return { end: startOfWeek(now) - dayMs, length: 7 }
  if (/本周|这周/.test(text))
    return { end: today, length: Math.round((today - startOfWeek(now)) / dayMs) + 1 }
  if (/昨天|昨日|前天/.test(text))
    return { end: today - (/前天/.test(text) ? 2 : 1) * dayMs, length: 1 }
  if (/最近|近|过去/.test(text)) {
    const length = Number(/(\d+)天/.exec(text)?.[1])
    if (length > 0 && length <= 30) return { end: today, length }
    if (/一周|七天/.test(text)) return { end: today, length: 7 }
    return
  }
  if (/月|年|日|周|天/.test(text) && !/今天|今日/.test(text)) return
  return { end: today, length: 1 }
}
export function extractMemories(q: string): MemoryInput[] {
  if (/别记|不要记|不要保存|忘掉|删除记忆|[?？]|密码|密钥|身份证|API.?Key/i.test(q)) return []
  const explicit = /^(?:请|帮我|请你)?记住/
  return q
    .split(/[,，。；;\n]/)
    .flatMap((part) => {
      const text = part
        .trim()
        .replace(/^(?:请|帮我|请你)?记住[：:]?/, '')
        .trim()
      if (
        !text ||
        text.length > 100 ||
        !(
          explicit.test(part.trim()) ||
          /喜欢|偏好|习惯|我一般|我通常|效率较?高|最近在准备|正在备考|以后不想|我的目标/.test(text)
        )
      )
        return []
      const kind: MemoryInput['kind'] = /备考|在准备|目标|期末/.test(text)
        ? 'goal'
        : /球|运动|跑|散步|骑行|步行/.test(text)
          ? 'movement'
          : /学习|复习|专注|自习/.test(text)
            ? 'study'
            : 'routine'
      return [{ text, kind }]
    })
    .slice(0, 6)
}
const duration = /([0-9零一二三四五六七八九十两半]+)(?:个)?(小时|分钟|分)/
const sportNames =
  /羽毛球|乒乓球|篮球|排球|网球|足球|跑步|慢跑|跑了|散步|步行|走路|骑行|游泳|瑜伽|跳绳|自由运动|健身/
export function interpret(question: string, now: number, draft?: Draft): Intent | undefined {
  const q = question
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/[。!]+$/, '')
  if (!q) return
  if (/安静一会|先别问|别追问|不用再问|想静静|别打扰/.test(q))
    return { type: 'reply', text: quietReply }
  if (/^(取消|算了|取消操作|不要了)$/.test(q)) return { type: 'cancel' }
  const match = q.match(duration)
  const minutes = match ? amount(match[1]!) * (match[2] === '小时' ? 60 : 1) : 0
  const reply = (text: string): Intent => ({ type: 'reply', text })
  if (/^(?:请|帮我|把时长|时长|时间)*(?:改成|改为|换成|调整为|调成|改到)/.test(q)) {
    if (!draft || draft.type === 'memory') return reply('你想改哪项任务？请先告诉我项目和时长。')
    if (
      !match ||
      q.indexOf(match[0]) + match[0].length !== q.length ||
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > (draft.type === 'timer' ? 180 : 1440) ||
      q.replace(match[0], '').match(/\d|学习|运动|休息|球/)
    )
      return reply('请直接说“改成 30 分钟”，或在草稿中手动修改。')
    if (draft.type === 'sport') return { ...draft, value: { ...draft.value, minutes } }
    return { ...draft, value: { ...draft.value, minutes } }
  }
  if (!/不要|别帮我|不想|明天|后天|下周|昨天/.test(q)) {
    if (/复盘今天|今日复盘|今天的?计划完成|今天完成了什么/.test(q))
      return { type: 'daily', page: 'review' }
    if (/学习.*延长|学习.*延期|推迟.*计划|顺延|调整.*(?:安排|计划|日程)|重新安排|重新规划/.test(q))
      return { type: 'daily', page: 'shift' }
    if (
      /(?:安排|规划|制定).*(?:今天|下午|晚上|全天|今日|一天|日程)|(?:今天|下午|晚上|全天|今日).*(?:怎么安排|计划|帮我安排)/.test(
        q,
      )
    )
      return { type: 'daily', page: 'new' }
  }
  if (supportFor(q) === 'mood' && !/记住|记录|补记|开始|查询|查看|不紧张|没有压力|不焦虑/.test(q))
    return { type: 'support', need: 'mood' }
  if (/下一节|下节课|查课表|看课表|空闲|空档|有空|多久上课/.test(q)) return { type: 'schedule' }
  if (/只想聊|只想坐|想安静|想静静|不想做|不想动/.test(q))
    return { type: 'support', need: 'listen' }
  const period = queryPeriod(q, now)
  if (period) return { type: 'records', period }
  const memories = extractMemories(question.normalize('NFKC').trim())
  if (memories.length) return { type: 'memory', value: memories }
  if (/不要|不想|取消|别记|没打|没跑|没有|并未|不曾|不需要|[?？]|吗$/.test(q)) return
  if (/刚才|刚刚|刚|补记|记录了|打了|跑了|踢了/.test(q) && sportNames.test(q)) {
    if (
      /昨天|前天|明天|上午|中午|下午|晚上|[点:]|[-+]\d|小时半|个半小时|小时又|或|和|以及|之前|小时前|分钟前|\d+[.-]\d+|再|然后/.test(
        q,
      ) ||
      q.replace(duration, '').match(duration)
    )
      return reply('请在运动补记里选择具体日期和时段。我能直接处理刚结束的单次运动。')
    const title = q.match(sportNames)![0]
    const kind: SportDraft['kind'] = title.endsWith('球')
      ? 'ball'
      : title.includes('跑')
        ? 'run'
        : /散步|步行|走路/.test(title)
          ? 'walk'
          : 'other'
    if (match && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440))
      return reply('请确认运动时长，补记需要 1 至 1440 分钟的整数。')
    if (!match) return reply('这次运动持续了多久？可以直接回复“30 分钟”。')
    return {
      type: 'sport',
      value: {
        kind,
        name: kind === 'walk' ? '步行' : title === '跑了' ? '跑步' : title,
        minutes,
        end: localInput(now),
      },
    }
  }
  const actions = parseActions(question)
  if (actions?.length === 1) return { type: 'timer', value: actions[0]! }
  if (actions) return { type: 'steps', steps: actions }
  const need = supportFor(q)
  if (need) return { type: 'support', need }
}
