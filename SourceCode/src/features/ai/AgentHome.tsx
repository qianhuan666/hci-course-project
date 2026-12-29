import { DailyCare } from './DailyCare'
import { PlannerLink } from './PlannerLink'
import { useWeather } from '../../app/useWeather'
import { weatherDescription } from '../../domain/weather'
import { activeMemories } from '../../domain/agent'
import { Link } from 'react-router-dom'
import { BookOpen, Footprints, Moon, CalendarDays, ChevronRight, Clock3, Leaf } from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { activePath, currentStudy, currentActivity } from '../../domain/selectors'
import { dayKey, timeOf } from '../../domain/time'
import { available, emptyTable } from '../../domain/timetable'
import { CampusHeader } from '../../ui/Campus'
import { AvatarArt, labels } from '../../ui/common'
import campus from '../../ui/Campus.module.css'
import { useAssistant } from './Assistant'
import { AgentChat } from './AgentChat'
import { MemoryLibrary, AgentSettings } from './AgentControls'
import { useAgent } from './AgentState'
import { localCards } from './summary'
import css from './Agent.module.css'

function GardenWeather() {
  const { weather, failed } = useWeather()
  return (
    <small>
      南理工 · 和平园
      {weather && !failed
        ? ' · ' + weatherDescription(weather.code) + ' ' + Math.round(weather.temperature) + '°C'
        : ''}
    </small>
  )
}

const tabs = { chat: '对话', plan: '今日计划', memory: '记忆', review: '复盘' } as const
const shortcuts = [
  ['/study', '学习', BookOpen],
  ['/move', '运动', Footprints],
  ['/rest', '休息', Moon],
] as const
function Manual() {
  return (
    <section className={css.stack}>
      <div className={css.line}>
        <h2>手动操作</h2>
        <Link to="/agent/me">全部功能</Link>
      </div>
      <div className={css.quick}>
        {shortcuts.map(([to, label, Icon]) => (
          <Link key={to} to={to}>
            <Icon size={20} />
            {label}
          </Link>
        ))}
      </div>
      <Link to="/today/manual">查看今日记录与手动补记 →</Link>
    </section>
  )
}
function Plan({ summary = false }: { summary?: boolean }) {
  const { state } = useApp()
  const { open } = useAssistant()
  const { steps } = useAgent()
  const plan = state.healthPlan?.date === dayKey(useNow()) ? state.healthPlan : undefined
  return (
    <section className={css.stack}>
      <div className={css.line}>
        <h2>今日计划</h2>
        <Link to="/today/schedule">日程课表</Link>
      </div>
      <PlannerLink />
      {plan ? (
        <>
          <b>
            {plan.goal} · 已勾选 {plan.done.length}/{plan.steps.length}
          </b>
          {plan.steps.map((a, i) =>
            !summary || i < 3 ? (
              <div className={css.line} key={i}>
                <span>
                  {plan.done.includes(i) ? '✓ ' : ''}
                  {plan.times?.[i]} {a.title}
                </span>
                <small>{a.minutes} 分钟</small>
              </div>
            ) : null,
          )}
          {summary && plan.steps.length > 3 && (
            <small>还有 {plan.steps.length - 3} 段，打开计划查看。</small>
          )}
        </>
      ) : (
        <p>今天还没有计划。可以说“学习 25 分钟，再休息 5 分钟”。</p>
      )}
      <button className="secondary" onClick={() => open({ mode: 'health', steps })}>
        {steps ? '核对分段计划' : plan ? '手动调整分段' : '手动制定分段计划'}
      </button>
    </section>
  )
}
function Review() {
  const { state } = useApp()
  const now = useNow()
  const { open } = useAssistant()
  const card = localCards(state, { end: now, length: 1 }, now)[0]!
  return (
    <section className={css.stack}>
      <h2>今天的记录</h2>
      <Link className="button" to="/agent/review">
        每日复盘与节奏反馈
      </Link>
      {card.rows.map((r, i) => (
        <div key={i} className={css.line}>
          <span>{r.label}</span>
          <b>
            {r.value ?? '未记录'} {r.days}
          </b>
        </div>
      ))}
      {card.details.map((r, i) => (
        <small key={i}>{r}</small>
      ))}
      <div className={css.row}>
        <button onClick={() => open({ mode: 'day' })}>今日复盘</button>
        <Link to="/today/weekly">每周回顾</Link>
        <Link to="/today/trends">数据趋势</Link>
      </div>
    </section>
  )
}
export function AgentHome() {
  const { state, minutes } = useApp()
  const { tab, select, profile, submit, draft, busy, sharing, steps } = useAgent()
  const { open } = useAssistant()
  const now = useNow()
  const date = dayKey(now)
  const active = activeMemories(profile, date)
  const hour = Number(timeOf(now).slice(0, 2))
  const greeting = hour < 6 || hour >= 18 ? '晚上好' : hour < 12 ? '上午好' : '下午好'
  const gap = available(state.timetable ?? emptyTable(date), now, minutes)
  const task = activePath(state)
  const activity = currentActivity(state)
  const title = activity ? activity.name || labels[activity.kind] : currentStudy(state)?.title
  const lesson = gap.next
  const pref = active.find(
    (m) =>
      (m.kind === 'study' || m.kind === 'movement') &&
      !/不|别|避免|拒绝|讨厌|减少|暂停/.test(m.text),
  )
  const suggestion =
    pref?.kind === 'study'
      ? '学习 25 分钟'
      : pref && /散步|步行/.test(pref.text)
        ? '步行 10 分钟'
        : undefined
  return (
    <div className={campus.page + ' ' + css.home}>
      <CampusHeader title="AI 管家" now={now} />
      <section className={css.hero}>
        <div>
          <GardenWeather />
          <h2>{greeting}，我是杉团</h2>
          {task ? (
            <Link to={task}>
              <Clock3 size={16} /> 继续当前任务 · {title} <ChevronRight size={16} />
            </Link>
          ) : lesson && !gap.inClass ? (
            <p>已预留 {state.timetable?.travel} 分钟路程</p>
          ) : (
            <p>{gap.inClass ? '这节课 ' + timeOf(lesson!.end) + ' 结束' : '想先做点什么？'}</p>
          )}
          <Link to="/today/schedule">
            <CalendarDays size={16} />
            {lesson
              ? (gap.inClass ? '上课中' : dayKey(lesson.start) === date ? '下一节' : '明天') +
                ' · ' +
                lesson.course.title +
                ' ' +
                timeOf(lesson.start) +
                (gap.inClass ? '' : ' · 可用 ' + gap.minutes + ' 分钟')
              : '今明暂无后续课程' + (minutes ? ' · 可用 ' + minutes + ' 分钟' : '')}
            <ChevronRight size={16} />
          </Link>
        </div>
        {state.preferences.showAvatar && (
          <button
            className={css.avatar}
            aria-label="与杉团聊天"
            onClick={() => {
              select('chat')
              requestAnimationFrame(() =>
                document
                  .querySelector<HTMLTextAreaElement>('textarea[aria-label="告诉杉团"]')
                  ?.focus(),
              )
            }}
          >
            <AvatarArt pose="idle" />
          </button>
        )}
      </section>
      <DailyCare home />
      <div className={css.layout}>
        <section className={css.box}>
          <div className={css.tabs} aria-label="管家工作区" role="group">
            {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => (
              <button aria-pressed={tab === k} key={k} onClick={() => select(k)}>
                {tabs[k]}
              </button>
            ))}
          </div>
          {tab === 'chat' ? (
            <AgentChat />
          ) : tab === 'plan' ? (
            <Plan />
          ) : tab === 'memory' ? (
            <MemoryLibrary />
          ) : (
            <Review />
          )}
        </section>
        <aside className={css.stack}>
          {tab !== 'plan' && (
            <div className={css.box}>
              <Plan summary />
            </div>
          )}
          {active.length > 0 && tab !== 'memory' && (
            <div className={css.box}>
              <div className={css.line}>
                <b>
                  <Leaf size={16} /> 本机偏好
                </b>
                <button className={css.link} onClick={() => select('memory')}>
                  管理记忆
                </button>
              </div>
              <p>{(pref ?? active[0])?.text}</p>
              {suggestion &&
                !task &&
                !draft &&
                !steps &&
                !sharing &&
                !busy &&
                (gap.minutes ?? 25) >= (pref?.kind === 'study' ? 25 : 10) && (
                  <button className="secondary" onClick={() => submit(suggestion)}>
                    预览{suggestion}
                  </button>
                )}
            </div>
          )}
          <div className={css.box}>
            <Manual />
          </div>
          <button className={css.link} onClick={() => open({ mode: 'listen' })}>
            只想聊聊？进入倾听模式
          </button>
        </aside>
      </div>
    </div>
  )
}
const tools = [
  ['今天与历史记录', '/today/manual'],
  ['学习', '/study'],
  ['运动与补记', '/move'],
  ['休息', '/rest'],
  ['睡眠记录', '/sleep'],
  ['每日规划', '/agent/day'],
  ['每日复盘', '/agent/review'],
  ['杉团眼中的我', '/agent/portrait'],
  ['日程课表', '/today/schedule'],
  ['健康中心', '/health'],
  ['数据趋势', '/today/trends'],
  ['情绪日记', '/today/mood'],
  ['习惯与目标', '/today/habits'],
  ['每周回顾', '/today/weekly'],
  ['设置', '/settings'],
] as const
export function AgentMe() {
  return (
    <div className={campus.page}>
      <CampusHeader title="我的" now={useNow()} />
      <AgentSettings />
      <section className={css.box}>
        <h2>全部功能</h2>
        <div className={css.tools}>
          {tools.map(([label, to]) => (
            <Link key={to} to={to}>
              {label}
              <ChevronRight size={16} />
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}
export function MemoryPage() {
  return (
    <div className={campus.page}>
      <CampusHeader title="杉团记忆" now={useNow()} />
      <div className={css.box}>
        <MemoryLibrary />
      </div>
      <Link to="/today">返回首页</Link>
    </div>
  )
}
