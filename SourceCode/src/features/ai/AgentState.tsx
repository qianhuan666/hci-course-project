import type { Preview } from '../../domain/dayPlanner'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../../app/state'
import { defaultProfile, type Profile } from '../../domain/agent'
import { dayKey, timeOf } from '../../domain/time'
import { available, emptyTable } from '../../domain/timetable'
import { localCards } from './summary'
import { complete, type Config } from './client'
import {
  supportText,
  quietReply,
  type Support,
  functions,
  decodeCall,
  interpret,
  type Draft,
  type Intent,
} from './agentTools'
import { activePath } from '../../domain/selectors'
import type { HealthAction } from '../../domain/wellbeing'

function useWorkspace(config?: Config) {
  const { state, send, services, minutes } = useApp()
  const profile = state.agent ?? defaultProfile
  const [draft, edit] = useState<Draft>()
  const [text, write] = useState('')
  const [turns, setTurns] = useState<
    { user: string; answer: string; need?: Support; quick?: boolean }[]
  >([])
  const [notice, tell] = useState('')
  const [record, track] = useState<string>()
  const [busy, wait] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const [dayRequest, setDayRequest] = useState<{ page: 'new' | 'shift' | 'review'; q: string }>()
  const [preview, setPreview] = useState<Preview>()
  const [receipt, setReceipt] = useState<Preview>()
  const [steps, prepare] = useState<HealthAction[]>()
  const [tab, select] = useState<'chat' | 'plan' | 'memory' | 'review'>('chat')
  const [sharing, share] = useState<string>()

  function patch(next: Partial<Profile>) {
    send({ type: 'agentProfile', profile: { ...profile, ...next } })
    if (next.memoryOn === false && draft?.type === 'memory') edit(undefined)
    if (next.memoryOn !== undefined || next.permission) {
      stop()
      share(undefined)
    }
  }
  function stop() {
    pending.current?.abort()
    pending.current = null
    wait(false)
  }
  useEffect(
    () => () => {
      if (pending.current) {
        pending.current.abort()
        pending.current = null
        wait(false)
      }
      share(undefined)
    },
    [config],
  )
  function clearConversation() {
    stop()
    edit(undefined)
    prepare(undefined)
    write('')
    setTurns([])
    setDayRequest(undefined)
    setPreview(undefined)
    tell('')
    track(undefined)
    share(undefined)
  }
  function append(user: string, answer: string, need?: Support, quick = false) {
    setTurns((prev) => [...prev.slice(-7), { user, answer, need, quick }])
  }
  function respond(q: string, intent: Intent, external = false) {
    const now = services.clock.now()
    let answer = ''
    tell('')
    share(undefined)
    write('')
    select('chat')
    setDayRequest(undefined)
    switch (intent.type) {
      case 'support':
        answer = supportText[intent.need]
        break
      case 'daily':
        setDayRequest({ page: intent.page, q })
        if (intent.page !== 'review') setPreview(undefined)
        answer =
          intent.page === 'review'
            ? '可以对照计划、实际记录和手动勾选。'
            : intent.page === 'shift'
              ? '先核对延期时长，再对照变化。原始计时会保留。'
              : '请核对目标和可用时段。我会避开课程和路程，确认后再写入日程。'
        break
      case 'cancel':
        setPreview(undefined)
        edit(undefined)
        prepare(undefined)
        answer = '已取消待确认的操作，原记录未改动。'
        break
      case 'steps':
        prepare(intent.steps)
        edit(undefined)
        answer = '已拆成 ' + intent.steps.length + ' 段，请先核对计划。'
        break
      case 'sport':
      case 'timer':
      case 'memory':
        if (intent.type === 'memory' && !profile.memoryOn) {
          answer = '记忆已暂停。可在「记忆」中重新开启。'
          break
        }
        edit(intent)
        prepare(undefined)
        answer =
          intent.type === 'memory'
            ? '提取了 ' + intent.value.length + ' 条候选记忆。只保留你确认的内容。'
            : intent.type === 'sport'
              ? '已按运动结束时间生成补记草稿，请核对时段。'
              : '请核对计时任务，确认后才会开始。'
        break
      case 'schedule': {
        const gap = available(state.timetable ?? emptyTable(dayKey(now)), now, minutes)
        answer = gap.next
          ? (gap.inClass
              ? '正在上课'
              : dayKey(gap.next.start) === dayKey(now)
                ? '下一节'
                : '明天') +
            ' · ' +
            gap.next.course.title +
            ' ' +
            timeOf(gap.next.start) +
            '–' +
            timeOf(gap.next.end) +
            (gap.inClass
              ? ''
              : '。预留 ' +
                state.timetable?.travel +
                ' 分钟路程，还可用 ' +
                gap.minutes +
                ' 分钟。')
          : '今明两天没有后续课程。'
        if (activePath(state)) answer += ' 你还有未结束的计时。'
        break
      }
      case 'records': {
        const card = localCards(state, intent.period, now)[0]!
        answer = [
          card.label,
          ...card.rows.map(
            (r) => r.label + ' ' + (r.value ?? '未记录') + (r.days ? ' · ' + r.days : ''),
          ),
          ...card.details,
        ].join(' · ')
        break
      }
      case 'reply':
        answer = intent.text
        break
    }
    append(
      q,
      (external ? '模型建议 · ' : '') + answer,
      intent.type === 'support' ? intent.need : undefined,
    )
  }
  function submit(value = text) {
    const q = value.trim()
    if (!q || busy) return
    const now = services.clock.now()
    if (/记住了什么|我的偏好|记忆库/.test(q) && !/^记住/.test(q)) {
      select('memory')
      write('')
      return
    }
    const intent = interpret(q, now, draft)
    if (intent) {
      respond(q, intent)
      return
    }
    if (/^(?:我想|我要|开始|去)?(?:学习|步行|跑步|午休|休息)$/.test(q)) {
      respond(q, { type: 'reply', text: '打算用多长时间？可以回复“25 分钟”。' })
      return
    }
    if (/^(?:我想|想|我要|去)?运动$/.test(q)) {
      respond(q, {
        type: 'reply',
        text: '想步行还是跑步？请告诉我项目和时间，例如“步行 10 分钟”。',
      })
      return
    }
    const last = turns.at(-1)
    if (
      last?.answer.startsWith('打算用多长时间') &&
      /^[\d一二三四五六七八九十两半]+(分钟|小时)$/.test(q.replace(/\s+/g, ''))
    ) {
      const inferred = interpret(last.user + q.replace(/\s+/g, ''), now)
      if (inferred?.type === 'timer') {
        respond(q, inferred)
        return
      }
    }
    if (
      last?.answer.startsWith('这次运动持续了多久') &&
      /^[\d一二三四五六七八九十两半]+(分钟|小时)$/.test(q.replace(/\s+/g, ''))
    ) {
      const inferred = interpret(last.user + q, now)
      if (inferred?.type === 'sport') {
        respond(q, inferred)
        return
      }
    }
    if (!config || !navigator.onLine) {
      respond(q, {
        type: 'reply',
        text: '本机暂时没能理解。可以说“学习 25 分钟”“刚打了半小时羽毛球”或“查今天的记录”。也可以手动操作。',
      })
      return
    }
    share(q)
  }
  async function request() {
    if (!sharing || !config || pending.current) return
    if (!navigator.onLine) {
      tell('当前离线，未发送。可以返回修改，联网后需重新确认。')
      return
    }
    const q = sharing
    const controller = new AbortController()
    pending.current = controller
    wait(true)
    tell('')
    try {
      const raw = await complete(
        config,
        [
          {
            role: 'system',
            content:
              '你是校园健康管家杉团。请根据用户本句话选择至多一个工具，仅生成候选操作。过去的运动用补记，未来日程不启动计时。缺少时长或语义不明先问问题。没有任何本地数据。不要声称已经执行、记录或读取。中文简短作答。',
          },
          { role: 'user', content: q },
        ],
        controller,
        undefined,
        functions,
      )
      if (pending.current !== controller) return
      const suggestion = decodeCall(raw, services.clock.now())

      respond(q, suggestion, true)
    } catch (e) {
      if (pending.current === controller)
        tell(
          (e instanceof Error ? e.message : '模型不可用。') + ' 未执行操作，可继续使用本机功能。',
        )
    } finally {
      if (pending.current === controller) {
        pending.current = null
        wait(false)
      }
    }
  }
  return {
    dayRequest,
    setDayRequest,
    preview,
    setPreview,
    receipt,
    setReceipt,
    profile,
    patch,

    draft,
    edit,
    turns,
    text,
    write,
    submit,
    respond,
    append,
    quietSupport: turns.at(-1)?.need ? () => append('安静一会儿', quietReply) : undefined,
    tab,
    select,
    record,
    track,
    notice,
    tell,
    steps,
    prepare,
    clearConversation,
    provider: config ? new URL(config.url).host : undefined,
    sharing,
    share,
    request,
    busy,
    stop,
  }
}
const Workspace = createContext<ReturnType<typeof useWorkspace> | null>(null)
export function AgentProvider({ children, config }: { children: ReactNode; config?: Config }) {
  const value = useWorkspace(config)
  return <Workspace.Provider value={value}>{children}</Workspace.Provider>
}
export function useAgent() {
  const workspace = useContext(Workspace)
  if (!workspace) throw new Error('缺少杉团工作区')
  return workspace
}
