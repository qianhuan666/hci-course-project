import { Listen, Planner } from './HealthTools'
import { AgentChat } from './AgentChat'
import { useAgent } from './AgentState'
import type { HealthAction } from '../../domain/wellbeing'
import care from './Care.module.css'
import { AvatarArt } from '../../ui/common'
import Personalize from './Personalize'
import { useMemo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Maximize2,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CalendarDays,
  History,
  Leaf,
  NotebookPen,
  Footprints,
  Target,
  Moon,
  MessageCircle,
  Coffee,
  Settings2,
  Square,
  Trash2,
  X,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../app/state'
import { dayKey, timeOf } from '../../domain/time'
import { queryPeriod, interpret } from './agentTools'
import mark from '../../ui/mark.svg'
import { complete, instructions, type Message } from './client'
import type { Launch, Session, Turn } from './Assistant'
import Setup, { Choices } from './Setup'
import {
  keys,
  formatReport,
  reportData,
  periodName,
  localCards,
  type LocalCard,
  type Period,
  type Scope,
} from './summary'
import css from './Assistant.module.css'

const prompts = {
  chat: '',
  day: '请按今天做了什么、值得肯定的一件事、明天可以试试，写一份今日复盘。',
  week: '请对比所选区间与上一周期的记录，说明数据是否充足，并给出一到两条建议。',
  plan: '',
  study: '请结合我选择的学习统计，帮我分析今天的学习节奏和间歇安排。',
  pause: '想在学习间隙休息一下，帮我安排一段短休。',
  exercise: '请给我两个适合现在的轻量运动建议。',
  goal: '我这周的运动目标完成得怎么样？请根据进度建议下一步。',
  workout: '请结合今天的运动记录，帮我做一次运动复盘。',
  sleep: '请对比最近七天和此前七天的睡眠记录，给我一条作息建议。',
  relax: '想短暂放松一下，请给我两个能在座位上做的选择。',
}
type Mode = keyof typeof prompts
type View = 'chat' | 'settings' | 'saved' | 'listen' | 'health' | 'agent'
const scenes = {
  today: {
    welcome: '今天过得怎么样？有什么想和我分享的吗？',
    chips: [
      ['day', '今日复盘', NotebookPen],
      ['week', '分析一周', CalendarDays],
      ['plan', '学习规划', BookOpen],
      ['relax', '放松一下', Leaf],
    ],
  },
  study: {
    welcome: '学习辛苦啦，有什么需要我帮忙的吗？',
    chips: [
      ['plan', '制定学习计划', BookOpen],
      ['study', '分析学习情况', NotebookPen],
      ['pause', '安排休息', Coffee],
      ['chat', '自由聊天', MessageCircle],
    ],
  },
  move: {
    welcome: '今天想活动一下吗？我们一起动起来吧！',
    chips: [
      ['exercise', '运动建议', Footprints],
      ['goal', '运动目标', Target],
      ['workout', '运动复盘', NotebookPen],
      ['chat', '自由聊天', MessageCircle],
    ],
  },
  rest: {
    welcome: '慢下来，给自己一点放松的时间吧。',
    chips: [
      ['sleep', '睡眠分析', Moon],
      ['relax', '放松建议', Leaf],
      ['day', '今日复盘', NotebookPen],
      ['chat', '自由聊天', MessageCircle],
    ],
  },
} as const
type Props = {
  launch: Launch
  session: Session
  update: (session: Session) => void
  close: () => void
}
function RecordCards({ cards, at }: { cards: LocalCard[]; at: number }) {
  return (
    <div className={css.records}>
      {cards.map((card, i) => (
        <section key={card.label}>
          <strong>{cards.length > 1 ? (i ? '上个周期' : '所选周期') : '健康足迹'}</strong>
          <small>{card.label}</small>
          {card.rows.some((r) => r.value !== null) || card.details.length ? (
            <>
              <dl>
                {card.rows.map((r) => (
                  <div key={r.label}>
                    <dt>{r.label}</dt>
                    <dd>
                      {r.value ?? '未记录'}
                      {r.days && <small>有记录 {r.days}</small>}
                    </dd>
                  </div>
                ))}
              </dl>
              {!!card.details.length && <small>{card.details.join(' · ')}</small>}
            </>
          ) : (
            <p>
              {card.label === dayKey(at) ? '今天还没有活动记录' : '这段时间还没有记录'}
              。完成一次学习或运动后，我就能帮你整理啦。
            </p>
          )}
        </section>
      ))}
    </div>
  )
}
function watchNetwork(refresh: () => void) {
  window.addEventListener('online', refresh)
  window.addEventListener('offline', refresh)
  return () => {
    window.removeEventListener('online', refresh)
    window.removeEventListener('offline', refresh)
  }
}
export default function Panel({ launch, session, update, close }: Props) {
  const { state, services, updateReviews } = useApp()
  const navigate = useNavigate()
  const { config, grants, turns } = session
  const online = useSyncExternalStore(watchNetwork, () => navigator.onLine)
  const scene = launch.scene ?? (launch.mode === 'plan' ? 'study' : 'today')
  const { welcome, chips } = scenes[scene]
  const hour = Number(timeOf(services.clock.now()).slice(0, 2))
  const greeting = hour < 6 || hour >= 18 ? '晚上好' : hour < 12 ? '上午好' : '下午好'
  const initial =
    launch.mode === 'settings' ||
    launch.mode === 'health' ||
    launch.mode === 'listen' ||
    launch.mode === 'agent'
      ? 'chat'
      : (launch.mode ?? 'chat')
  const [actions, prepare] = useState<HealthAction[] | undefined>(launch.steps)
  const agent = useAgent()
  const [view, setView] = useState<View>(
    launch.mode === 'settings' ||
      launch.mode === 'health' ||
      launch.mode === 'listen' ||
      launch.mode === 'agent'
      ? launch.mode
      : 'chat',
  )
  const [mode, setMode] = useState<Mode>(initial)
  const [question, write] = useState(prompts[initial])
  const [asOf, stamp] = useState(() => services.clock.now())
  const [period, range] = useState<Period>(launch.period ?? { end: asOf, length: 1 })
  const [caption, title] = useState(launch.caption)
  const [selected, attach] = useState<Scope[]>(launch.scene ? [] : grants)
  const [history, include] = useState(false)
  const [preview, expand] = useState(initial === 'day' || initial === 'week')
  const [busy, setBusy] = useState(false)
  const [output, stream] = useState('')
  const [notice, notify] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const latest = useRef<HTMLElement>(null)
  const pending = useRef<AbortController | null>(null)
  const reviews = state.aiReviews ?? []
  const previous = turns.at(-1)
  const context = history && previous && !previous.local ? previous : undefined
  const data = useMemo(() => reportData(state, period, asOf), [state, period, asOf])
  const options = Object.keys(data[0]!.fields) as Scope[]
  const shared = selected.filter((k) => options.includes(k))
  const summary = config ? formatReport(data, shared) : ''
  const local = formatReport(
    data,
    keys.filter((k) => k !== 'notes' && k !== 'feelings'),
  )
  const showReport = mode === 'day' || mode === 'week'
  useLayoutEffect(() => {
    const trigger = document.activeElement
    const el = dialog.current!
    el.showModal()
    const old = document.body.style.overflow
    const gap = window.innerWidth - document.documentElement.clientWidth
    const padding = document.body.style.paddingRight
    document.body.style.overflow = 'hidden'
    if (gap > 0) document.body.style.paddingRight = gap + 'px'
    return () => {
      pending.current?.abort()
      el.close()
      document.body.style.overflow = old
      document.body.style.paddingRight = padding
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const area = log.current
    if (!area) return
    if (!previous && !busy && !notice && mode === 'chat') {
      area.scrollTop = 0
      return
    }
    if (
      !busy &&
      !notice &&
      mode === 'chat' &&
      latest.current &&
      (!launch.scene || previous?.local)
    ) {
      const y = latest.current.getBoundingClientRect().top - area.getBoundingClientRect().top
      area.scrollTop += y - 12
    } else area.scrollTop = area.scrollHeight
  }, [previous, output, mode, view, busy, notice, launch.scene])
  function change(next: Mode) {
    const now = services.clock.now()
    setMode(next)
    write(
      next === 'plan' && launch.scene
        ? '我想安排一段学习，请帮我规划学习和休息时间。'
        : prompts[next],
    )
    stamp(now)
    range({ end: now, length: next === 'week' || next === 'sleep' ? 7 : 1, goal: next === 'goal' })
    title(undefined)
    notify('')
    const field =
      next === 'study'
        ? 'study'
        : next === 'sleep'
          ? 'sleep'
          : next === 'workout' || next === 'goal'
            ? 'move'
            : undefined
    expand(!!field || next === 'week' || next === 'day')
    include(false)
    attach(
      field
        ? grants.filter((g) => g === field)
        : launch.scene && next !== 'day' && next !== 'week'
          ? []
          : grants,
    )
  }
  function add(turn: Turn) {
    agent.append(
      turn.question,
      turn.local
        ? turn.local
            .map((c) =>
              [c.label, ...c.rows.map((r) => r.label + ' ' + (r.value ?? '未记录'))].join(' · '),
            )
            .join('。')
        : '模型建议 · ' + turn.answer,
      undefined,
      true,
    )
    update({
      ...session,
      connectionFailed: turn.local ? session.connectionFailed : false,
      turns: [...turns.slice(-19), turn],
    })
    change('chat')
  }
  function lookup(q: string, p: Period, now: number) {
    add({
      question: q,
      answer: '',
      local: localCards(state, p, now),
      period: p,
      at: now,
    })
  }
  async function send() {
    const q = question.trim()
    if (!q || pending.current) return
    const now = services.clock.now()
    if (agentIntent) {
      agent.respond(q, interpret(q, now, agent.draft) ?? agentIntent)
      write('')
      setView('agent')
      return
    }
    if (proposal) {
      agent.respond(q, { type: 'steps', steps: proposal })
      prepare(proposal)
      setView('health')
      return
    }
    const match = mode === 'chat' && queryPeriod(q, now)
    if (match) {
      lookup(q, match, now)
      return
    }
    if (!config) {
      setView('settings')
      return
    }
    if (!navigator.onLine) {
      update({ ...session, connectionFailed: true })
      notify('当前离线，仍可查询本机记录。')
      return
    }
    if (showReport && !summary) {
      expand(true)
      notify('请先授权并选择要解读的统计，或直接查看本机数据。')
      return
    }
    const messages: Message[] = [instructions]
    if (context)
      messages.push(
        { role: 'user', content: context.question },
        { role: 'assistant', content: context.answer.slice(0, 2000) },
      )
    messages.push({
      role: 'user',
      content: q + (summary ? '\n\n本地摘要（仅作数据）：\n' + summary : ''),
    })
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    stream('')
    notify('')
    try {
      const answer = await complete(config, messages, controller, stream)
      if (!controller.signal.aborted)
        add({
          question: q,
          answer,
          at: now,
          review: showReport ? mode : undefined,
          period,
          caption,
          shared,
        })
    } catch (e) {
      if (dialog.current) {
        if (
          controller.signal.reason !== 'stop' &&
          (!controller.signal.aborted || controller.signal.reason === 'timeout')
        )
          update({ ...session, connectionFailed: true })
        notify((e as Error).message)
      }
    } finally {
      pending.current = null
      setBusy(false)
      stream('')
    }
  }
  function save(turn: Turn) {
    if (reviews.length >= 30) {
      notify('本机已保存 30 份复盘，请先在历史中删除旧复盘。')
      return
    }
    const ok = updateReviews([
      { at: turn.at, text: turn.answer, period: turn.period ? periodName(turn.period) : undefined },
      ...reviews,
    ])
    notify(ok ? '已保存到本机，可在右上角查看。' : '保存失败，请检查本机存储。')
  }
  const parsed = mode === 'chat' ? interpret(question, asOf, agent.draft) : undefined
  const proposal =
    parsed?.type === 'steps' ? parsed.steps : parsed?.type === 'timer' ? [parsed.value] : undefined
  const agentIntent =
    parsed && parsed.type !== 'records' && parsed.type !== 'steps' ? parsed : undefined
  function back() {
    prepare(undefined)
    setView('chat')
  }
  const localQuery = mode === 'chat' && !!queryPeriod(question, asOf)
  return (
    <dialog
      ref={dialog}
      className={css.dialog}
      aria-label="AI 杉团"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header className={css.head}>
        {view !== 'chat' && (
          <button aria-label="返回对话" className={css.icon} onClick={back}>
            <ArrowLeft />
          </button>
        )}
        <img src={mark} alt="" width="30" />
        <strong>
          {view === 'chat'
            ? 'AI 杉团'
            : view === 'settings'
              ? '杉团设置'
              : view === 'health'
                ? '健康计划'
                : view === 'listen'
                  ? '倾听模式'
                  : view === 'agent'
                    ? '管家工作区'
                    : '本机复盘'}
        </strong>
        {(view === 'chat' || view === 'agent') && (
          <button
            className={css.icon}
            aria-label="展开到 AI 杉团"
            title="展开到 AI 杉团"
            disabled={busy || agent.busy}
            onClick={() => {
              if (view === 'chat' && mode === 'chat' && question.trim()) agent.write(question)
              agent.select('chat')
              close()
              navigate('/agent')
            }}
          >
            <Maximize2 size={17} />
          </button>
        )}
        {view === 'chat' && (
          <>
            {launch.onFold && (
              <button
                className={css.fold}
                aria-label="收起悬浮杉团"
                disabled={busy}
                onClick={() => {
                  launch.onFold?.()
                  close()
                }}
              >
                收起
              </button>
            )}
            <button
              className={css.icon}
              disabled={busy}
              aria-label="已保存的复盘"
              onClick={() => setView('saved')}
            >
              <History />
            </button>
            <button
              className={css.icon}
              disabled={busy}
              aria-label="杉团设置"
              onClick={() => setView('settings')}
            >
              <Settings2 />
            </button>
          </>
        )}
        <button aria-label="关闭杉团" className={css.icon} onClick={close}>
          <X />
        </button>
      </header>
      {launch.pausedCamera && (
        <div className={css.paused} role="status">
          识别已暂停，关闭聊天后可手动恢复。
        </div>
      )}
      {view === 'listen' ? (
        <Listen config={config} close={close} onQuiet={launch.onQuiet} />
      ) : view === 'health' ? (
        <Planner config={config} initial={actions} back={back} close={close} />
      ) : view === 'agent' ? (
        <AgentChat
          close={close}
          back={back}
          plan={() => {
            prepare(agent.steps)
            setView('health')
          }}
        />
      ) : view === 'settings' ? (
        <Setup
          session={session}
          apply={(next, done) => {
            update(next)
            attach(launch.scene && mode === 'chat' ? [] : next.grants)
            include(false)
            notify('')
            if (done) setView('chat')
          }}
        />
      ) : view === 'saved' ? (
        <div className={css.setup}>
          {!reviews.length && <p>还没有保存的复盘。生成后点击「保存到本机」即可在这里查看。</p>}
          {reviews.map((item, i) => (
            <article key={item.at}>
              <strong>
                {item.period ?? dayKey(item.at)} · {timeOf(item.at)} 生成
              </strong>
              <p className={css.text}>{item.text}</p>
              <button
                className={css.link}
                onClick={() => {
                  if (
                    window.confirm('删除本机的这份复盘？') &&
                    !updateReviews(reviews.filter((_, j) => j !== i))
                  )
                    window.alert('删除失败，请检查本机存储。')
                }}
              >
                删除复盘
              </button>
            </article>
          ))}
        </div>
      ) : (
        <>
          <div className={css.scroll} ref={log}>
            {!turns.length && mode === 'chat' && (
              <div className={css.welcome}>
                {state.preferences.showAvatar && (
                  <div
                    className={css.portrait}
                    data-cap={scene === 'rest' && (hour >= 20 || hour < 6)}
                  >
                    <AvatarArt
                      pose={scene === 'today' ? 'idle' : scene === 'rest' ? 'sleepPrep' : scene}
                    />
                  </div>
                )}
                <h2>{greeting}，我是杉团</h2>
                <p>{welcome}</p>
              </div>
            )}
            {agent.turns.some((t) => !t.quick) && (
              <details className={css.turn}>
                <summary>杉团页的对话</summary>
                {agent.turns
                  .filter((t) => !t.quick)
                  .map((t, i) => (
                    <p key={i}>
                      {t.user} · {t.answer}
                    </p>
                  ))}
              </details>
            )}
            {turns.map((t, i) => (
              <article
                key={i}
                ref={i === turns.length - 1 ? latest : undefined}
                className={css.turn}
              >
                <p className={css.question}>{t.question}</p>
                <small>
                  {t.local ? '本机查询 · 未联网' : '杉团 · AI 生成'}
                  {t.review && t.period ? ' · ' + periodName(t.period) : ''}
                </small>
                {t.local ? (
                  <RecordCards cards={t.local} at={t.at} />
                ) : (
                  <p className={css.text}>{t.answer}</p>
                )}
                {t.local && (
                  <button
                    className={css.link}
                    onClick={() => {
                      close()
                      navigate(
                        '/today/trends?end=' +
                          dayKey(t.period?.end ?? t.at) +
                          '&size=' +
                          (t.period?.length ?? 7),
                      )
                    }}
                  >
                    查看详细记录
                  </button>
                )}
                {t.review && (
                  <button
                    className={css.link}
                    disabled={reviews.some((r) => r.at === t.at)}
                    onClick={() => save(t)}
                  >
                    {reviews.some((r) => r.at === t.at) ? '已保存' : '保存到本机'}
                  </button>
                )}
              </article>
            ))}
            {!!previous && !busy && (
              <div className={css.inline}>
                {!previous.local && (
                  <button
                    className={css.link}
                    onClick={() => {
                      change(previous.review ?? 'chat')
                      if (previous.period) range(previous.period)
                      title(previous.caption)
                      attach(previous.shared ?? [])
                      write(previous.question)
                      expand(true)
                      notify('请核对本次附带的数据后重新发送。')
                    }}
                  >
                    重新生成
                  </button>
                )}
                <button
                  className={css.link}
                  onClick={() => {
                    update({ ...session, turns: [] })
                    agent.clearConversation()
                    agent.clearConversation()
                    change('chat')
                  }}
                >
                  <Trash2 size={15} />
                  清空对话
                </button>
              </div>
            )}
            {!busy && (
              <>
                <div className={care.tools}>
                  <button onClick={() => setView('health')}>
                    <Target size={17} />
                    健康计划
                  </button>
                  <button onClick={() => setView('listen')}>
                    <MessageCircle size={17} />
                    听我说说
                  </button>
                </div>
                <div className={css.chips}>
                  {chips.map(([id, label, Icon]) => (
                    <button
                      key={id}
                      aria-pressed={id === 'chat' ? undefined : mode === id}
                      onClick={() => {
                        change(mode === id ? 'chat' : id)
                        if (id === 'chat') dialog.current?.querySelector('textarea')?.focus()
                      }}
                    >
                      <Icon size={17} />
                      {label}
                    </button>
                  ))}
                </div>
                <div className={css.inline}>
                  <button className={css.link} onClick={() => setView('agent')}>
                    管家工作区
                  </button>
                  <button
                    className={css.link}
                    onClick={() =>
                      lookup(
                        '今天的记录',
                        { end: services.clock.now(), length: 1 },
                        services.clock.now(),
                      )
                    }
                  >
                    查今日记录
                  </button>
                  <button
                    className={css.link}
                    onClick={() =>
                      lookup(
                        '近七天的记录',
                        { end: services.clock.now(), length: 7 },
                        services.clock.now(),
                      )
                    }
                  >
                    查近七天
                  </button>
                </div>
                {(mode === 'plan' ||
                  mode === 'relax' ||
                  mode === 'exercise' ||
                  mode === 'pause') && (
                  <Personalize
                    taskDraft={launch.task}
                    key={mode}
                    plan={mode === 'plan'}
                    write={write}
                  />
                )}
                {showReport && (
                  <section className={css.report}>
                    <b>{caption ?? (mode === 'day' ? '今日复盘' : '近七天回顾')} · 本机预览</b>
                    <p className={css.text}>{local}</p>
                    <small>时长按时、分、秒显示。睡眠按醒来日统计。</small>
                  </section>
                )}
              </>
            )}
            {busy && (
              <article className={css.turn}>
                <p className={css.question}>{question}</p>
                <p className={css.text} aria-live="polite">
                  {output || '杉团正在整理…'}
                </p>
              </article>
            )}
            {notice && (
              <div role="status" className={css.notice}>
                {notice}
              </div>
            )}
          </div>
          <div className={css.bottom}>
            {agentIntent && !proposal ? (
              <small>本机处理 · 涉及操作时先核对</small>
            ) : proposal ? (
              <button className={css.connect} onClick={() => void send()}>
                本机操作 · 核对{proposal.length === 1 ? '计时任务' : '分段计划'}，不联网
              </button>
            ) : !config ? (
              <button className={css.connect} onClick={() => setView('settings')}>
                本机查询模式 · 配置模型后可对话 <ArrowUp size={15} />
              </button>
            ) : (
              <details
                open={preview}
                onToggle={(e) => expand(e.currentTarget.open)}
                className={css.preview}
              >
                <summary>
                  {!online
                    ? '连接异常 · 离线'
                    : session.connectionFailed
                      ? '连接异常'
                      : 'AI 已连接'}{' '}
                  · {new URL(config.url).host} ·{' '}
                  {localQuery
                    ? '仅本机查询'
                    : summary
                      ? periodName(period) +
                        ' · 附带 ' +
                        shared.length +
                        ' 项' +
                        (context ? '及上轮对话' : '')
                      : context
                        ? '附上轮对话'
                        : '仅发问题'}{' '}
                  · 调整
                </summary>
                <fieldset disabled={busy} className={css.form}>
                  <small>
                    本次发送至 {new URL(config.url).origin}，按服务商计费。每次发送前请核对。
                  </small>
                  <Choices
                    options={options.filter((k) => grants.includes(k))}
                    selected={selected}
                    change={attach}
                  />
                  {previous && !previous.local && (
                    <label className={css.check}>
                      <input
                        type="checkbox"
                        checked={history}
                        onChange={(e) => include(e.target.checked)}
                      />
                      附上轮问答（最多 2000 字回复）
                    </label>
                  )}
                  {summary && <p className={css.text}>{summary}</p>}
                  <div className={css.inline}>
                    <button
                      className={css.link}
                      onClick={() => {
                        attach([])
                        include(false)
                        expand(false)
                      }}
                    >
                      本次不附带
                    </button>
                    <button className={css.link} onClick={() => setView('settings')}>
                      管理授权
                    </button>
                  </div>
                </fieldset>
              </details>
            )}
            <div className={css.compose}>
              <textarea
                maxLength={800}
                disabled={busy}
                aria-label="和杉团说点什么"
                value={question}
                onChange={(e) => write(e.target.value)}
                placeholder={
                  mode === 'plan'
                    ? '填入规划问题，或直接说说学习目标'
                    : '例如，今天学习了多久？或“学习 25 分钟”'
                }
                rows={2}
                onKeyDown={(e) => {
                  if (!e.nativeEvent.isComposing && e.key === 'Enter' && (e.ctrlKey || e.metaKey))
                    void send()
                }}
              />
              {busy ? (
                <button aria-label="停止生成" onClick={() => pending.current?.abort()}>
                  <Square size={17} />
                </button>
              ) : (
                <button
                  aria-label={
                    proposal || agentIntent ? '预览操作' : localQuery ? '本机查询' : '发送'
                  }
                  disabled={!question.trim()}
                  onClick={() => void send()}
                >
                  <ArrowUp size={20} />
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </dialog>
  )
}
