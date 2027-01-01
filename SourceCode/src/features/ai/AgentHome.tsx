import { CareInsights } from './CareInsights'
import { DailyCare } from './DailyCare'
import { PlannerLink } from './PlannerLink'
import { useWeather } from '../../app/useWeather'
import { weatherDescription } from '../../domain/weather'
import { healthFacts } from '../../domain/guidance'
import { Link, useSearchParams } from 'react-router-dom'
import { useEffect } from 'react'
import { ReminderSwitch } from '../../app/AndroidReminders'
import { ChevronRight, Clock3, HeartPulse } from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { activePath, currentStudy, currentActivity } from '../../domain/selectors'
import { dayKey } from '../../domain/time'
import { CampusHeader } from '../../ui/Campus'
import { AvatarArt, labels } from '../../ui/common'
import campus from '../../ui/Campus.module.css'
import { useAssistant } from './Assistant'
import { AgentChat } from './AgentChat'
import { MemoryLibrary } from './AgentControls'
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

const tabs = { chat: '对话', plan: '今日健康计划', memory: '记忆', review: '复盘' } as const
function Plan() {
  const { state, send } = useApp()
  const { open } = useAssistant()
  const { steps } = useAgent()
  const plan = state.healthPlan?.date === dayKey(useNow()) ? state.healthPlan : undefined
  return (
    <section className={css.stack}>
      <h2>今日健康计划</h2>
      {plan?.times && (
        <>
          <label className="row">
            <input
              type="checkbox"
              checked={!!plan.foregroundReminder}
              onChange={(e) =>
                send({
                  type: 'healthPlan',
                  plan: { ...plan, foregroundReminder: e.target.checked },
                })
              }
            />
            提醒我今天的计划
          </label>
          {plan.foregroundReminder && <ReminderSwitch type="plan" />}
        </>
      )}
      <PlannerLink />
      {plan ? (
        <>
          <b>
            {plan.goal} · 已勾选 {plan.done.length}/{plan.steps.length}
          </b>
          {plan.steps.map((a, i) => (
            <div className={css.line} key={i}>
              <span>
                {plan.done.includes(i) ? '✓ ' : ''}
                {plan.times?.[i]} {a.title}
              </span>
              <small>{a.minutes} 分钟</small>
            </div>
          ))}
        </>
      ) : null}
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
        <Link to="/today/report?from=agent">健康成长报告</Link>
        <Link to="/today/weekly">每周回顾</Link>
        <Link to="/today/trends">数据趋势</Link>
      </div>
    </section>
  )
}
export function AgentHome() {
  const { state } = useApp()
  const { tab, select, turns, text, draft, quietSupport } = useAgent()
  const { open } = useAssistant()
  const now = useNow()
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (params.get('tab') === 'plan') {
      select('plan')
      setParams({}, { replace: true })
    }
  }, [params, setParams, select])
  const facts = healthFacts(state, now).slice(0, 2)
  const task = activePath(state)
  const activity = currentActivity(state)
  const title = activity ? activity.name || labels[activity.kind] : currentStudy(state)?.title
  const compact = !!turns.length || !!draft || !!text.trim() || tab !== 'chat'
  return (
    <div className={campus.page + ' ' + css.home}>
      <CampusHeader title="AI 杉团" now={now} />
      <section className={css.hero} data-compact={compact}>
        <div>
          {!compact && <GardenWeather />}
          {task ? (
            <Link to={task}>
              <Clock3 size={16} />
              继续当前任务 · {title}
              <ChevronRight size={16} />
            </Link>
          ) : (
            <h2>
              {compact ? '杉团在听' : facts.length ? '今天过得怎么样？' : '你现在感觉怎么样？'}
            </h2>
          )}
          {!compact && !task && <p>想聊聊，还是一起放松一下？</p>}
          {facts.length > 0 && (
            <small className={css.summary}>
              {facts.map((f) => f.label + ' ' + f.value).join(' · ')}
            </small>
          )}
        </div>
        {state.preferences.showAvatar && !compact && (
          <button
            className={css.avatar}
            aria-label="与杉团聊天"
            onClick={() =>
              document
                .querySelector<HTMLTextAreaElement>('textarea[aria-label="告诉杉团"]')
                ?.focus()
            }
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
          <section className={css.box} aria-label="健康摘要">
            <div className={css.line}>
              <h2>
                <HeartPulse size={18} /> 今日健康
              </h2>
              <Link to="/health">健康中心 →</Link>
            </div>
            {facts.length ? (
              facts.map((f) => (
                <div key={f.label}>
                  <div className={css.line}>
                    <b>{f.label}</b>
                    <strong>{f.value}</strong>
                  </div>
                  <small>{f.detail}</small>
                </div>
              ))
            ) : (
              <p>今天还没有相关记录。可以直接和杉团聊聊。</p>
            )}
            <Link to="/agent/portrait">杉团眼中的我 →</Link>
            <Link to="/settings">关怀与通知设置 →</Link>
          </section>
          {tab !== 'memory' && <CareInsights />}
          <button
            className={css.link}
            onClick={() =>
              open({ mode: 'listen', onQuiet: tab === 'chat' ? quietSupport : undefined })
            }
          >
            只想聊聊？进入倾听模式
          </button>
        </aside>
      </div>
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
