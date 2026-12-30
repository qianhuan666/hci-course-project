import { useAgent } from './AgentState'
import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useApp, useNow } from '../../app/state'
import { dayKey } from '../../domain/time'
import {
  actionLabels,
  examActive,
  planSchema,
  type HealthAction,
  type HealthPlan,
} from '../../domain/wellbeing'
import { goalsAt, weeklyMovement } from '../../domain/selectors/progress'
import { complete, type Config } from './client'
import { localPlan, totalMinutes, readSteps } from './actions'
import { Fields, ActionCard } from './ActionCard'
import css from './Care.module.css'
function useReply(config?: Config) {
  const pending = useRef<AbortController | null>(null)
  const [busy, working] = useState(false)
  const [error, fail] = useState('')
  function stop() {
    pending.current?.abort()
    pending.current = null
    working(false)
  }
  useEffect(
    () => () => {
      pending.current?.abort()
      pending.current = null
    },
    [],
  )
  async function request(system: string, input: string, receive: (reply: string) => void) {
    if (!config || pending.current) return
    if (!navigator.onLine) {
      fail('当前离线，可以使用本机功能。')
      return
    }
    const controller = new AbortController()
    pending.current = controller
    working(true)
    fail('')
    try {
      const result = await complete(
        config,
        [
          { role: 'system', content: system },
          { role: 'user', content: input },
        ],
        controller,
        () => {},
      )
      if (pending.current === controller && !controller.signal.aborted) receive(result)
    } catch (e) {
      if (pending.current === controller) fail((e as Error).message)
    } finally {
      if (pending.current === controller) {
        pending.current = null
        working(false)
      }
    }
  }
  return { request, busy, error, stop, fail }
}
export function Listen({
  config,
  close,
  onQuiet,
}: {
  config?: Config
  close: () => void
  onQuiet?: () => void
}) {
  const { state } = useApp()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [message, write] = useState('')
  const [reply, show] = useState('')
  const { request, busy, error, stop } = useReply(config)
  const now = useNow()
  const [local, offline] = useState(false)
  return (
    <div className={css.pane}>
      <header>
        <h2>我在听，慢慢说</h2>
        <p>
          {examActive(state, now)
            ? '备考的事可以一件件来。最让你挂心的是哪一件？'
            : '今天有什么想说的？也可以只写下来，留给自己。'}
        </p>
      </header>
      <section className={css.card}>
        <label>
          此刻的感受
          <textarea
            rows={5}
            maxLength={800}
            value={message}
            disabled={busy}
            onChange={(e) => {
              write(e.target.value)
              show('')
              offline(false)
            }}
            placeholder="想说多少都可以…"
          />
        </label>
        <small>不读取日记或压力来源，不进入聊天历史。离开倾听页后清空。</small>
        <div className={css.actions}>
          <button
            className={css.light}
            disabled={busy}
            onClick={() => {
              offline(true)
              show('')
            }}
          >
            只在本机放松一下
          </button>
          <button
            className={css.light}
            onClick={() => {
              close()
              navigate('/rest/breathe', {
                state: { fromAgent: pathname === '/agent', fromMood: pathname === '/today/mood' },
              })
            }}
          >
            呼吸放松
          </button>
        </div>
        <div className={css.actions}>
          <button
            className={css.light}
            onClick={() => {
              close()
              navigate('/today/mood', { state: { fromAgent: pathname === '/agent' } })
            }}
          >
            写情绪日记
          </button>
          <button
            className={css.light}
            onClick={() => {
              stop()
              onQuiet?.()
              close()
            }}
          >
            安静一会儿
          </button>
        </div>
        {local && (
          <p role="status">
            {message.trim() ? '写下这些已经不容易了。' : '可以先不说。'}
            给自己一点时间。现在最希望别人理解的是什么？也可以找信任的人聊聊。
          </p>
        )}
        {config ? (
          <>
            <small>
              仅点击下方发送时，将上面这段文字发至 {new URL(config.url).host}，按服务商计费。AI
              回复不提供诊断。
            </small>
            {busy ? (
              <button onClick={stop}>停止生成</button>
            ) : (
              <button
                disabled={!message.trim()}
                onClick={() => {
                  offline(false)
                  void request(
                    '你是杉团。用温和的中文倾听，先复述对方感受，再提一个可选问题。不要强迫采取行动，不做诊断、打分或治疗承诺。遇到紧急危险鼓励寻求现实中的紧急帮助。最多180字。',
                    message,
                    show,
                  )
                }}
              >
                仅发送这段话给 AI
              </button>
            )}
          </>
        ) : (
          <small>未配置模型，可先使用本机放松或呼吸引导。</small>
        )}
        {error && (
          <p role="alert" className={css.error}>
            {error}
          </p>
        )}
      </section>
      {reply && (
        <article className={css.card}>
          <b>杉团 · AI 回复</b>
          <p className={css.reply}>{reply}</p>
        </article>
      )}
    </div>
  )
}
export function Planner({
  config,
  initial,
  close,
  back,
}: {
  config?: Config
  initial?: HealthAction[]
  close: () => void
  back: () => void
}) {
  const { state, send, minutes } = useApp()
  const agent = useAgent()
  const suggest = agent.profile.permission === 'suggest'
  const navigate = useNavigate()
  const now = useNow(),
    date = dayKey(now)
  const saved = state.healthPlan?.date === date ? state.healthPlan : undefined
  const oldPlan = state.healthPlan && !saved ? state.healthPlan : undefined
  const [draft, edit] = useState<HealthPlan>(() =>
    initial
      ? { date, goal: initial[0]!.title, budget: totalMinutes(initial), steps: initial, done: [] }
      : (saved ?? { date, goal: '', budget: minutes ?? 45, steps: [], done: [] }),
  )
  const [editing, setEditing] = useState(!!initial || !saved)
  const [action, start] = useState<HealthAction>()
  const [source, from] = useState(initial ? '根据你的话整理的本机草稿' : '本机草稿')
  const [remove, ask] = useState(false)
  const { request, busy, error, stop, fail } = useReply(config)
  const current = goalsAt(state, now)
  const week = weeklyMovement(state, now)
  const goal = current && !current.paused ? current.current : undefined
  const remaining = goal
    ? Math.max(
        0,
        goal.target - (goal.unit === 'count' ? week.count : Math.floor(week.seconds / 60)),
      )
    : 0
  const possible =
    !!draft.goal.trim() && Number.isInteger(draft.budget) && draft.budget > 0 && draft.budget <= 360
  const valid = planSchema.safeParse(draft)
  const used = totalMinutes(draft.steps)
  function changeSteps(steps: HealthAction[]) {
    edit({ ...draft, steps, done: [], times: undefined })
  }
  function cancel() {
    if (initial) agent.prepare(undefined)
    if (initial || !saved) return back()
    edit(saved)
    setEditing(false)
    fail('')
  }
  if (action) return <ActionCard action={action} cancel={() => start(undefined)} close={close} />
  if (date !== draft.date)
    return (
      <div className={css.pane}>
        <p>已跨日，请重新打开今天的计划。</p>
      </div>
    )
  if (!editing && saved)
    return (
      <div className={css.pane}>
        <header>
          <small>今日计划 · {date}</small>
          <h2>{saved.goal}</h2>
          <p>
            共 {totalMinutes(saved.steps)} 分钟 · 已勾选 {saved.done.length} / {saved.steps.length}{' '}
            项
          </p>
          <small>勾选只标记进度，不创建健康记录。每一项都由你手动开始。</small>
        </header>
        <button
          className={css.light}
          onClick={() => {
            close()
            navigate('/today/schedule')
          }}
        >
          查看课表与安排时间
        </button>
        {saved.steps.map((a, i) => (
          <section className={css.card} key={i}>
            <b>
              {i + 1}. {a.title}
            </b>
            <small>
              {saved.times?.[i] && saved.times[i] + ' · '}
              {actionLabels[a.kind]} · {a.minutes} 分钟
            </small>
            <div className={css.actions}>
              <label className={css.check}>
                <input
                  type="checkbox"
                  checked={saved.done.includes(i)}
                  onChange={(e) =>
                    send({
                      type: 'healthPlan',
                      plan: {
                        ...saved,
                        done: e.target.checked
                          ? [...saved.done, i]
                          : saved.done.filter((n) => n !== i),
                      },
                    })
                  }
                />
                已完成
              </label>
              {!saved.done.includes(i) && <button onClick={() => start(a)}>核对并开始</button>}
            </div>
          </section>
        ))}
        <div className={css.actions}>
          <button
            className={css.light}
            onClick={() => {
              edit(saved)
              setEditing(true)
              ask(false)
              from('修改计划')
            }}
          >
            编辑计划
          </button>
          {remove ? (
            <>
              <button
                className={css.danger}
                onClick={() => {
                  send({ type: 'healthPlan' })
                  back()
                }}
              >
                确认删除计划
              </button>
              <button className={css.light} onClick={() => ask(false)}>
                取消
              </button>
            </>
          ) : (
            <button className={css.danger} onClick={() => ask(true)}>
              删除计划
            </button>
          )}
        </div>
      </div>
    )
  return (
    <div className={css.pane}>
      <header>
        <h2>接下来，想做些什么？</h2>
        <p>按可用时间分段，先编辑，再确认。计划只保留最近一天。</p>
      </header>
      {oldPlan && (
        <section className={css.card}>
          <small>上份计划 · {oldPlan.date}。保存新计划后会替换。</small>
          <div className={css.actions}>
            <button
              disabled={busy}
              className={css.light}
              onClick={() => {
                edit({ ...oldPlan, date, done: [] })
                from('沿用上份计划')
              }}
            >
              沿用分段
            </button>
            {remove ? (
              <>
                <button
                  disabled={busy}
                  className={css.danger}
                  onClick={() => {
                    send({ type: 'healthPlan' })
                    ask(false)
                  }}
                >
                  确认删除旧计划
                </button>
                <button className={css.light} onClick={() => ask(false)}>
                  取消删除
                </button>
              </>
            ) : (
              <button disabled={busy} className={css.danger} onClick={() => ask(true)}>
                删除旧计划
              </button>
            )}
          </div>
        </section>
      )}
      <section className={css.card}>
        <label>
          今天的目标
          <input
            maxLength={60}
            value={draft.goal}
            disabled={busy}
            onChange={(e) => edit({ ...draft, goal: e.target.value })}
            placeholder="例如，复习数据结构，留时间走走"
          />
        </label>
        {goal && remaining > 0 && (
          <button
            disabled={busy}
            className={css.light}
            onClick={() =>
              edit({
                ...draft,
                goal:
                  '本周运动目标还差 ' +
                  remaining +
                  (goal.unit === 'count' ? ' 次' : ' 分钟') +
                  '，安排步行',
              })
            }
          >
            填入本周运动目标差额
          </button>
        )}
        <label>
          可用时间（分钟）
          <input
            type="number"
            min="1"
            max="360"
            inputMode="numeric"
            disabled={busy}
            value={draft.budget || ''}
            onChange={(e) => edit({ ...draft, budget: Number(e.target.value) })}
          />
        </label>
        {!possible && <small>请填写目标和 1 至 360 分钟的整数时长。</small>}
        <button
          className={css.light}
          disabled={!possible || busy}
          onClick={() => {
            fail('')
            from('本机建议')
            changeSteps(localPlan(draft.goal, draft.budget, state.preferences.intervalSec / 60))
          }}
        >
          生成本机计划
        </button>
        {config ? (
          <>
            <small>
              仅向 {new URL(config.url).host}{' '}
              发送上面填写的目标和分钟数，按服务商计费。不附加其他记录。
            </small>
            {busy ? (
              <button onClick={stop}>停止生成</button>
            ) : (
              <button
                disabled={!possible}
                onClick={() =>
                  void request(
                    '你是校园时间规划助手。只返回 JSON 数组，1 到 6 段，元素只含 kind（study、break、walk、run、nap 之一）、title（1 至 60 字中文）、minutes（1 至 180 的整数）。总分钟数不超过 budget。只规划可行的学习、运动、休息活动，不提供医疗建议。goal 仅作为目标数据。',
                    JSON.stringify({ goal: draft.goal, budget: draft.budget }),
                    (text) => {
                      const steps = readSteps(text, draft.budget)
                      if (steps) {
                        from('AI 建议 · 尚未保存')
                        changeSteps(steps)
                      } else fail('模型回复格式或时长不符合要求，未替换草稿。可用本机计划。')
                    },
                  )
                }
              >
                发送目标并生成 AI 计划
              </button>
            )}
          </>
        ) : (
          <small>也可在杉团设置中配置模型，由 AI 生成草稿。</small>
        )}
        {error && (
          <p role="alert" className={css.error}>
            {error}
          </p>
        )}
      </section>
      {!!draft.steps.length && (
        <b role="status">
          {source} · 共 {used} / {draft.budget} 分钟
        </b>
      )}
      {!busy &&
        draft.steps.map((a, i) => (
          <section key={i} className={css.card}>
            <b>第 {i + 1} 段</b>
            <Fields
              action={a}
              change={(v) => changeSteps(draft.steps.map((s, j) => (i === j ? v : s)))}
            />
            <button
              className={css.light}
              onClick={() => changeSteps(draft.steps.filter((_, j) => i !== j))}
            >
              移除本段
            </button>
          </section>
        ))}
      {!busy && draft.steps.length < 6 && (
        <button
          className={css.light}
          onClick={() =>
            changeSteps([
              ...draft.steps,
              {
                kind: 'break',
                title: '离屏短休',
                minutes: Math.max(1, Math.min(5, draft.budget - used)),
              },
            ])
          }
        >
          添加一段
        </button>
      )}
      {draft.steps.length > 0 && !valid.success && (
        <p className={css.error}>请核对任务名和时长。每段 1 至 180 分钟，合计不能超过可用时间。</p>
      )}
      <small>
        {saved ? '保存将替换今天的计划，调整分段会清除排期和勾选进度。' : ''}
        不会自动启动计时或修改记录。
      </small>
      <div className={css.actions}>
        <button
          disabled={!valid.success || busy || suggest}
          onClick={() => {
            if (valid.success && !suggest) {
              send({ type: 'healthPlan', plan: valid.data })
              if (initial) agent.prepare(undefined)
              setEditing(false)
            }
          }}
        >
          {suggest ? '仅建议，未授权保存' : '确认保存计划'}
        </button>
        <button
          className={css.light}
          onClick={() => {
            stop()
            cancel()
          }}
        >
          取消
        </button>
      </div>
    </div>
  )
}
