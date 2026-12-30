import { rhythms, withRhythm } from '../../domain/dayPlanner'
import { ReminderSwitch, isAndroid } from '../../app/AndroidReminders'
import { useRef, useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { useWeather } from '../../app/useWeather'
import { useAgent } from './AgentState'
import {
  buildDay,
  checkDay,
  defaults,
  needsShift,
  todayPlan,
  type DayInput,
  type Preview,
} from '../../domain/dayPlanner'
import { dayKey, timeOf, campusTime } from '../../domain/time'
import { emptyTable, lessons } from '../../domain/timetable'
import { activePath } from '../../domain/selectors'
import { CampusHeader } from '../../ui/Campus'
import campus from '../../ui/Campus.module.css'
import css from './Daily.module.css'

export default function DayBoard() {
  const now = useNow()
  return (
    <div className={campus.page}>
      <CampusHeader title="每日规划" now={now} />
      <Board key={dayKey(now)} now={now} />
    </div>
  )
}
function Board({ now }: { now: number }) {
  const { state, services, persistDay } = useApp()
  const { dayRequest, preview, setPreview, receipt, setReceipt, profile } = useAgent()
  const [params] = useSearchParams()
  const recover = params.has('recover')
  const q = params.has('chat') ? (dayRequest?.q ?? '') : ''
  const date = dayKey(now)
  const prior = todayPlan(state, now)
  const { weather, failed } = useWeather()
  const [shift, choose] = useState(
    !!prior &&
      (!!preview?.shift ||
        (recover && !preview) ||
        params.has('shift') ||
        (params.has('chat') && dayRequest?.page === 'shift') ||
        !!prior.done.length ||
        needsShift(state, now)),
  )
  const [input, setInput] = useState<DayInput>(() => {
    if (preview?.plan.date === date) return preview.input
    const initial = defaults(state, now, q)
    if (prior) initial.start = timeOf(now)
    const m = /(?:延长|延期|推迟|顺延)(?:了)?\s*(\d+|半)\s*(?:个)?(小时|分钟)/.exec(q)
    if (m) initial.delay = (m[1] === '半' ? 0.5 : Number(m[1])) * (m[2] === '小时' ? 60 : 1)
    if (recover)
      return prior
        ? { ...initial, delay: 0, maxDuration: 20, remind: !!prior.foregroundReminder }
        : withRhythm(initial, '恢复日')
    return initial
  })
  const [initialPreview] = useState(() =>
    recover && !preview ? buildDay(state, now, input, shift, weather) : undefined,
  )
  useEffect(() => {
    if (initialPreview?.preview) setPreview(initialPreview.preview)
  }, [initialPreview, setPreview])
  const [message, report] = useState(initialPreview?.issue ?? '')
  const [retry, mark] = useState(false)
  const [undoFailed, failUndo] = useState(false)
  const ref = useRef<HTMLElement>(null)
  const busy = useRef(false)
  const table = state.timetable ?? emptyTable(date)
  const courses = lessons(table, date)
  const saved =
    receipt &&
    JSON.stringify(receipt.plan) === JSON.stringify(state.healthPlan) &&
    receipt.plan.date === date
      ? receipt
      : undefined
  const issue = preview ? checkDay(state, now, preview) : undefined
  function reset() {
    setPreview(undefined)
    mark(false)
    report('')
  }
  function change(value: Partial<DayInput>) {
    reset()
    setInput({ ...input, ...value })
  }
  function generate() {
    const result = buildDay(state, services.clock.now(), input, shift, failed ? undefined : weather)
    setPreview(result.preview)
    mark(false)
    report(result.issue ?? '')
    if (result.preview)
      if (window.matchMedia('(max-width:900px)').matches)
        requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start' }))
  }
  function commit(d: Preview) {
    if (busy.current) return
    const reason = checkDay(state, services.clock.now(), d)
    if (reason) {
      report(reason)
      return
    }
    busy.current = true
    if (!persistDay(d.prior, d.plan)) {
      busy.current = false
      mark(true)
      return
    }
    busy.current = false
    setReceipt(d)
    setInput({ ...input, delay: 15, maxDuration: undefined })
    reset()
    failUndo(false)
    choose(true)
    if (window.matchMedia('(max-width:900px)').matches)
      requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start' }))
  }
  function undo(d: Preview) {
    if (!persistDay(d.plan, d.prior, true)) {
      failUndo(true)
      return
    }
    setReceipt(undefined)
    choose(false)
    report('已撤销本次排期，原计划和记录保持不变。')
  }
  return (
    <>
      <div className={css.bar}>
        <Link to="/today">返回首页</Link>
        <Link to="/today/schedule">日程课表</Link>
        <Link to="/agent/review">每日复盘</Link>
      </div>
      <div className={css.layout}>
        <section className={css.box}>
          <h2>今天想完成什么？</h2>
          {recover && (
            <p>
              减量预览 ·{' '}
              {initialPreview
                ? prior
                  ? '保留已完成项，待办每项最多 20 分钟。'
                  : '按恢复日生成轻量安排。'
                : '已保留原有草稿，可修改后重新生成。'}
              确认前不会改变日程。
            </p>
          )}
          {q && <p>你的要求 · {q}</p>}
          {prior && (
            <>
              <p>
                当前计划 · {prior.goal} · 已勾选 {prior.done.length}/{prior.steps.length}
              </p>
              <div className={css.choices}>
                {['重新规划', '顺延待办'].map((label, i) => (
                  <button
                    key={label}
                    aria-pressed={shift === !!i}
                    onClick={() => {
                      reset()
                      choose(!!i)
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
          {shift ? (
            <>
              <label>
                待办顺延（分钟）
                <input
                  type="number"
                  min="0"
                  max="360"
                  value={input.delay}
                  onChange={(e) => change({ delay: Number(e.target.value) })}
                />
              </label>
              <label>
                待办时长上限（可选，分钟）
                <input
                  inputMode="numeric"
                  type="number"
                  min="1"
                  max="180"
                  placeholder="留空保留原时长"
                  value={input.maxDuration ?? ''}
                  onChange={(e) =>
                    change({ maxDuration: e.target.value ? Number(e.target.value) : undefined })
                  }
                />
              </label>
            </>
          ) : (
            <>
              <section className={css.block} aria-label="今日节奏">
                <b>今天想怎么过？</b>
                <div className={css.bar}>
                  {rhythms.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={input.rhythm === r}
                      className={input.rhythm === r ? undefined : 'secondary'}
                      onClick={() => change(withRhythm(input, r))}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <small>
                  仅调整今天的草稿。恢复日留白，均衡日搭配活动，专注日保留两轮间歇。你可以再改时长。
                </small>
              </section>
              <label>
                今日目标
                <input
                  maxLength={60}
                  value={input.goal}
                  onChange={(e) => change({ goal: e.target.value })}
                />
              </label>
              <div className={css.trio}>
                {(['study', 'rest', 'movement'] as const).map((key, i) => (
                  <label key={key}>
                    {['学习', '短休', '步行'][i]}（分）
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="180"
                      value={input[key]}
                      onChange={(e) => change({ [key]: Number(e.target.value) })}
                    />
                  </label>
                ))}
              </div>
              <div className={css.pair}>
                <label>
                  学习与短休轮数
                  <select
                    value={input.rounds}
                    onChange={(e) => change({ rounds: Number(e.target.value) })}
                  >
                    <option value={1}>一轮</option>
                    <option value={2}>两轮，分散安排</option>
                  </select>
                </label>
                <label>
                  午休（分）
                  <input
                    type="number"
                    min="0"
                    max="150"
                    inputMode="numeric"
                    value={input.nap}
                    onChange={(e) => change({ nap: Number(e.target.value) })}
                  />
                </label>
              </div>
              <small>填 0 可跳过。两轮会重复学习与短休，步行和午休只排一次。</small>
              <label className={css.check}>
                <input
                  type="checkbox"
                  checked={input.evening}
                  onChange={(e) => change({ evening: e.target.checked })}
                />
                学习安排在 19:00 后
              </label>
            </>
          )}
          <div className={css.pair}>
            <label>
              最早开始
              <input
                type="time"
                value={input.start}
                onChange={(e) => change({ start: e.target.value })}
              />
            </label>
            <label>
              最晚结束
              <input
                type="time"
                value={input.until}
                onChange={(e) => change({ until: e.target.value })}
              />
            </label>
          </div>
          {shift && <small>按原时段与最早开始中较晚的时间顺延。填 0 只避开已过时段和课表。</small>}
          <label className={css.check}>
            <input
              type="checkbox"
              checked={input.remind}
              onChange={(e) => change({ remind: e.target.checked })}
            />
            {isAndroid ? '开启本次日程提醒' : '开启本次日程的应用内提醒'}
          </label>
          {input.remind && <ReminderSwitch type="plan" />}
          <small>日程保存后生效，专注、午休和免打扰时暂停。系统通知可在设置中单独开启。</small>
          <button onClick={generate}>{shift ? '预览顺延' : '生成今日安排'}</button>
          {message && <p role="status">{message}</p>}
          {activePath(state) && <Link to={activePath(state)!}>当前有计时，排期不会结束它 →</Link>}
          <div className={css.divider}>
            <h3>固定课表 · 课前预留 {table.travel} 分钟</h3>
            {courses.length ? (
              courses.map((c) => (
                <div className={css.bar} key={c.course.id}>
                  <b>{c.course.title}</b>
                  <span>
                    {timeOf(c.start)} – {timeOf(c.end)}
                  </span>
                </div>
              ))
            ) : (
              <Link to="/today/schedule">暂无课程，去添加课表</Link>
            )}
          </div>
        </section>
        <section className={css.box} ref={ref}>
          {preview ? (
            <>
              <h2>{preview.shift ? '调整前后对照' : '核对今日安排'}</h2>
              {preview.reasons.map((r) => (
                <p key={r}>{r}</p>
              ))}
              {prior && !preview.shift && (
                <small>采纳将替换今天的原计划「{prior.goal}」，不会修改计时和健康记录。</small>
              )}
              {preview.plan.steps.map((a, i) => {
                const frozen = preview.locked.includes(i)
                const before = preview.prior?.times?.[i]
                const time = preview.plan.times![i]!
                const end = campusTime(date + 'T' + time) + a.minutes * 60000
                function update(start: string, duration: number) {
                  const p = preview!.plan
                  const steps = p.steps.map((x, j) => (i === j ? { ...x, minutes: duration } : x))
                  setPreview({
                    ...preview!,
                    plan: {
                      ...p,
                      times: p.times!.map((v, j) => (i === j ? start : v)),
                      steps,
                      budget: steps.reduce((n, x) => n + x.minutes, 0),
                    },
                  })
                  mark(false)
                }
                return (
                  <article className={css.block} key={i}>
                    <div className={css.bar}>
                      <b>
                        {i + 1} · {a.title}
                      </b>
                      <small>
                        {frozen
                          ? '保留原时段'
                          : Number.isFinite(end)
                            ? '至 ' + timeOf(end)
                            : '待核对'}
                      </small>
                    </div>
                    {preview.shift && before && (
                      <small>
                        原定 {before} · {preview.prior!.steps[i]!.minutes} 分钟 → {time} ·{' '}
                        {a.minutes} 分钟
                      </small>
                    )}
                    <div className={css.pair}>
                      <label>
                        开始时间
                        <input
                          type="time"
                          disabled={frozen}
                          value={time}
                          onChange={(e) => update(e.target.value, a.minutes)}
                        />
                      </label>
                      <label>
                        时长（分钟）
                        <input
                          type="number"
                          min="1"
                          max="180"
                          disabled={frozen}
                          value={a.minutes || ''}
                          onChange={(e) => update(time, Number(e.target.value))}
                        />
                      </label>
                    </div>
                  </article>
                )
              })}
              {issue && <p role="alert">{issue}</p>}
              {retry && (
                <div role="alert">计划未保存 · 日程未写入 · 提醒未变更。请检查本机存储后重试。</div>
              )}
              <div className={css.bar}>
                <button disabled={!!issue} onClick={() => commit(preview)}>
                  {retry ? '重试保存' : preview.shift ? '确认调整' : '采纳计划'}
                </button>
                <button className="secondary" onClick={reset}>
                  {prior ? '保持原计划' : '取消安排'}
                </button>
              </div>
            </>
          ) : saved ? (
            <>
              <h2>
                <CheckCircle2 /> 已完成排期
              </h2>
              <b>计划 · 已保存 {saved.plan.steps.length} 项</b>
              <Link to="/today/schedule">日程 · 已写入今日时间轴 →</Link>
              <p>
                提醒 ·{' '}
                {saved.plan.foregroundReminder
                  ? state.preferences.planNotifications
                    ? '已启用应用内提醒，系统通知受设备权限限制'
                    : '已启用应用内提醒'
                  : '本次日程未开启提醒'}
              </p>
              <button
                className="secondary"
                disabled={profile.permission === 'suggest'}
                onClick={() => undo(saved)}
              >
                {undoFailed ? '重试撤销' : '撤销本次排期'}
              </button>
              {undoFailed && <p role="alert">撤销失败，原数据未改动。</p>}
            </>
          ) : (
            <>
              <h2>{prior ? '当前安排' : '安排预览'}</h2>
              {prior ? (
                prior.steps.map((a, i) => (
                  <div key={i} className={css.bar}>
                    <span>
                      {prior.times?.[i] ?? '待排期'} · {a.title}
                    </span>
                    <small>{a.minutes} 分钟</small>
                  </div>
                ))
              ) : (
                <p>填写目标和时间后生成预览。课程和路程优先保留，确认前不会写入日程。</p>
              )}
              <Link to="/agent/review">对照实际记录与计划 →</Link>
            </>
          )}
        </section>
      </div>
    </>
  )
}
