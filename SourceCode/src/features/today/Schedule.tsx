import { ReminderSwitch } from '../../app/AndroidReminders'
import { PlannerLink } from '../ai/PlannerLink'
import { HealthBack } from './HealthBack'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, ScanLine, Plus, Clock3 } from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { carePriority } from '../../domain/selectors/health'
import { activePath, prefersQuiet } from '../../domain/selectors'
import { dayKey, timeOf, campusTime } from '../../domain/time'
import { actionLabels, planSchema, type HealthPlan } from '../../domain/wellbeing'
import {
  DAY,
  emptyTable,
  lessons,
  weekday,
  weekNumber,
  midnight,
  plusDays,
  available,
  arrange,
  slots,
  overlaps,
  busySlots,
  records,
  tableIssue,
  type Timetable,
  type Course,
} from '../../domain/timetable'
import { useAssistant } from '../ai/Assistant'
import { ConfirmButton, labels } from '../../ui/common'
import { CampusHeader } from '../../ui/Campus'
import { useLaunch } from '../../ui/useLaunch'
import campus from '../../ui/Campus.module.css'
import { CourseEditor, repeats, type Edit } from './CourseEditor'
import css from './Schedule.module.css'

function FreeTime({ table, now }: { table: Timetable; now: number }) {
  const { state, minutes, place } = useApp()
  const [manual, set] = useState(String(minutes ?? ''))
  const launch = useLaunch()
  const limit = Number(manual)
  const valid = manual === '' || (Number.isInteger(limit) && limit > 0 && limit <= 180)
  const gap = available(table, now, valid && manual ? limit : undefined)
  const path = activePath(state)
  const free = gap.minutes
  const pause = state.preferences.homeAdvicePause
  const recommend =
    state.preferences.showHomeAdvice &&
    carePriority(state, now) === 'available' &&
    pause !== dayKey(now) &&
    !(typeof pause === 'number' && pause > now)
  return (
    <section className={css.hero}>
      <h2>
        <Clock3 size={19} />
        现在有多长时间？
      </h2>
      {gap.next ? (
        <p>
          {gap.inClass ? '上课中' : '下一节'} · {gap.next.course.title} {gap.next.course.room} ·{' '}
          {dayKey(gap.next.start) !== dayKey(now) ? '明天 ' : ''}
          {timeOf(gap.next.start)}–{timeOf(gap.next.end)}
        </p>
      ) : (
        <p>今明两天没有后续课程。可以手动填写空闲时间。</p>
      )}
      {gap.leave !== undefined && !gap.inClass && (
        <small>
          已预留路程 {table.travel} 分钟 ·{' '}
          {gap.leave <= now
            ? '该出发了'
            : (dayKey(gap.leave) !== dayKey(now) ? '明天 ' : '') + timeOf(gap.leave) + ' 前出发'}
        </small>
      )}
      <label>
        个人可用时间（分钟）
        <input
          type="number"
          min={1}
          max={180}
          value={manual}
          placeholder="按课表计算"
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {!valid ? (
        <p role="alert">请填写 1 至 180 的整数，或清空限制。</p>
      ) : (
        free !== undefined && (
          <>
            <strong>
              {gap.inClass
                ? '下课后再安排活动'
                : free > 0
                  ? '可用 ' + free + ' 分钟'
                  : '暂无空闲时间'}
            </strong>
            {free >= 1 && !path && recommend && (
              <div className={css.row}>
                <button onClick={() => launch('break', Math.min(free, 3))}>
                  离屏短休 {Math.min(free, 3)} 分钟
                </button>
                {free >= 5 && !prefersQuiet(state, place, now) && (
                  <button className="secondary" onClick={() => launch('walk', Math.min(10, free))}>
                    步行 {Math.min(10, free)} 分钟
                  </button>
                )}
              </div>
            )}
            {free > 0 && !path && !state.preferences.showHomeAdvice && (
              <small>在首页健康概览开启活动推荐，可在这里选择适合空档的活动。</small>
            )}
          </>
        )
      )}
      {path && <Link to={path}>返回当前任务</Link>}
    </section>
  )
}
function PlanTime({ plan, table, now }: { plan: HealthPlan; table: Timetable; now: number }) {
  const { send } = useApp()
  const [start, setStart] = useState(timeOf(now + 60000))
  const [delay, postpone] = useState('15')
  const [result, preview] = useState<string[] | null>()
  const [error, warn] = useState('')
  const [mode, setMode] = useState<'shift' | 'schedule'>(plan.times ? 'shift' : 'schedule')
  const n = Number(delay)
  const from = mode === 'shift' ? now : campusTime(plan.date + 'T' + start)
  const valid =
    mode === 'shift'
      ? Number.isInteger(n) && n >= 0 && n <= 360 && !!delay
      : !!start && Number.isFinite(from)
  function calculate() {
    const times = arrange(plan, table, from, mode === 'shift' ? n : 0, mode)
    const ok = times && planSchema.safeParse({ ...plan, times }).success
    preview(ok ? times : null)
    warn(ok ? '' : '当天空档不足，或与已完成的安排重叠。请缩短计划或调整开始时间。')
  }
  return (
    <section className={css.card}>
      <h2>{plan.times ? '调整健康计划' : '为计划安排时间'}</h2>
      <strong>{plan.goal}</strong>
      {plan.times && (
        <div className={css.row}>
          {(['shift', 'schedule'] as const).map((k) => (
            <button
              key={k}
              className="secondary"
              aria-pressed={k === mode}
              onClick={() => {
                setMode(k)
                preview(undefined)
                warn('')
              }}
            >
              {k === 'shift' ? '学习延期' : '重新排期'}
            </button>
          ))}
        </div>
      )}
      {mode === 'shift' ? (
        <label>
          延后分钟数
          <input
            type="number"
            min={0}
            max={360}
            value={delay}
            onChange={(e) => {
              postpone(e.target.value)
              preview(undefined)
            }}
          />
        </label>
      ) : (
        <label>
          计划开始时间
          <input
            type="time"
            value={start}
            onChange={(e) => {
              setStart(e.target.value)
              preview(undefined)
            }}
          />
        </label>
      )}
      <small>
        {mode === 'shift'
          ? '保留勾选项和当前学习段，将后续待办顺延。填 0 可仅避开冲突。'
          : '按顺序安排全部分段。'}
        自动避开课程和路程，不改变实际计时或记录。
      </small>
      <button disabled={!valid} onClick={calculate}>
        预览调整
      </button>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className={css.fields}>
          {plan.steps.map((a, i) => (
            <div key={i} className={css.row}>
              <span>{a.title}</span>
              <b>
                {plan.times?.[i] ?? '未安排'} → {result[i]}
              </b>
            </div>
          ))}
          <div className={css.row}>
            <button
              onClick={() => {
                send({ type: 'healthPlan', plan: { ...plan, times: result } })
                preview(undefined)
                setMode('shift')
              }}
            >
              确认排期
            </button>
            <button className="secondary" onClick={() => preview(undefined)}>
              取消调整
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
function Settings({ table, save }: { table: Timetable; save: (next: Timetable) => void }) {
  const [term, pick] = useState(table.term)
  const [travel, set] = useState(String(table.travel))
  const [notice, tell] = useState('')
  return (
    <details className={css.card}>
      <summary>学期和路程设置</summary>
      <div className={css.fields}>
        <label>
          第一周的周一
          <input
            type="date"
            min="2000-01-01"
            max="2099-12-31"
            value={term}
            onChange={(e) => {
              pick(e.target.value)
              tell('')
            }}
          />
        </label>
        <label>
          课前路程（分钟）
          <input
            type="number"
            value={travel}
            min={0}
            max={180}
            onChange={(e) => {
              set(e.target.value)
              tell('')
            }}
          />
        </label>
        <small>更改学期会重新计算单双周。路程统一用于上课前的空闲计算和后续排期。</small>
        <button
          onClick={() => {
            const next = { ...table, term, travel: Number(travel) }
            if (!term || weekday(term) !== 0) {
              tell('请选择学期第一周的星期一。')
              return
            }
            if (
              !travel ||
              Number(travel) < 0 ||
              Number(travel) > 180 ||
              !Number.isInteger(Number(travel))
            ) {
              tell('请填 0 至 180 的整数分钟。')
              return
            }
            const issue = tableIssue(next)
            if (issue) {
              tell(issue)
              return
            }
            save(next)
            tell('设置已保存')
          }}
        >
          保存设置
        </button>
        {notice && <small role="status">{notice}</small>}
      </div>
    </details>
  )
}
export default function Schedule() {
  const { state, send } = useApp()
  const { open } = useAssistant()
  const now = useNow()
  const today = dayKey(now)
  const [date, select] = useState(today)
  const [editor, edit] = useState<Edit>()
  const table = state.timetable ?? emptyTable(today)
  const plan = state.healthPlan?.date === date ? state.healthPlan : undefined
  const week = weekNumber(date, table.term)
  const start = midnight(date)
  const rows: {
    start: number
    end: number
    title: string
    type: string
    id: string
    course?: Course
    link?: string
    conflict?: boolean
  }[] = []
  for (const l of lessons(table, date))
    rows.push({
      ...l,
      title: l.course.title,
      type: '课程 · ' + repeats[l.course.repeat],
      id: l.course.id,
    })
  const blocks = busySlots(table, date)
  if (plan?.times)
    slots(plan).forEach((s, i) =>
      rows.push({
        ...s,
        id: 'plan' + i,
        title: plan.steps[i]!.title,
        type:
          (plan.done.includes(i) ? '已勾选' : '计划') + ' · ' + actionLabels[plan.steps[i]!.kind],
        conflict: !plan.done.includes(i) && blocks.some((b) => overlaps(s, b)),
      }),
    )
  records(state, date, now).forEach((r, i) =>
    rows.push({ ...r, id: 'r' + i, type: r.running ? '进行中' : '记录' }),
  )
  for (const a of state.activities) {
    const b = state.breaks.find((b) => b.id === a.breakId)
    const from = a.startedAt ?? b?.windowStart
    const to = a.endedAt ?? a.runningSpans.at(-1)?.end ?? now
    if (from === undefined || from >= start + DAY || to <= start) continue
    rows.push({
      id: a.id,
      start: Math.max(from, start),
      end: Math.min(to, start + DAY),
      type: a.status === 'confirmed' ? '记录' : a.status === 'paused' ? '暂停中' : '进行中',
      title: a.name || labels[a.kind],
      link: a.status === 'confirmed' ? '/records/' + a.id : (activePath(state) ?? undefined),
    })
  }
  rows.sort((a, b) => a.start - b.start)
  function save(next: Timetable) {
    send({ type: 'timetable', table: next })
  }
  function remove(c: Course) {
    save({ ...table, courses: table.courses.filter((v) => v.id !== c.id) })
  }
  function skip(c: Course, d: string) {
    save({
      ...table,
      courses: table.courses.map((v) =>
        v.id === c.id
          ? { ...v, skip: v.skip.includes(d) ? v.skip.filter((s) => s !== d) : [...v.skip, d] }
          : v,
      ),
    })
  }
  const [notice, notify] = useState('')
  return (
    <div className={campus.page}>
      <CampusHeader now={now} title="全天日程" />
      <HealthBack />
      <div className={css.layout}>
        <div className={css.stack}>
          {editor ? (
            <CourseEditor
              edit={editor}
              table={table}
              date={date}
              finish={(d) => {
                edit(undefined)
                if (d) {
                  select(d)
                  notify('已保存，可在全部课程中查看。')
                }
              }}
            />
          ) : (
            <>
              <section className={css.card}>
                <div className={css.date}>
                  <button
                    aria-label="前一天"
                    className="secondary"
                    disabled={date <= '2000-01-01'}
                    onClick={() => select(plusDays(date, -1))}
                  >
                    <ChevronLeft />
                  </button>
                  <input
                    aria-label="日程日期"
                    type="date"
                    value={date}
                    min="2000-01-01"
                    max="2099-12-31"
                    onChange={(e) => {
                      if (e.target.validity.valid && e.target.value) select(e.target.value)
                    }}
                  />
                  <button
                    aria-label="后一天"
                    className="secondary"
                    disabled={date >= '2099-12-31'}
                    onClick={() => select(plusDays(date, 1))}
                  >
                    <ChevronRight />
                  </button>
                </div>
                <div className={css.row}>
                  <b>
                    {week > 0
                      ? '第 ' + week + ' 周 · ' + (week % 2 ? '单周' : '双周')
                      : '学期开始前'}{' '}
                    · 星期{'一二三四五六日'[weekday(date)]}
                  </b>
                  {date !== today && (
                    <button className="secondary" onClick={() => select(today)}>
                      回到今天
                    </button>
                  )}
                </div>
                <div className={css.row}>
                  <button
                    onClick={() => {
                      notify('')
                      edit({ kind: 'new' })
                    }}
                  >
                    <Plus size={16} />
                    添加课程
                  </button>
                  <button
                    className="secondary"
                    onClick={() => {
                      notify('')
                      edit({ kind: 'import' })
                    }}
                  >
                    <ScanLine size={16} />
                    截图导入
                  </button>
                </div>
                {notice && <small role="status">{notice}</small>}
              </section>
              <Settings table={table} save={save} />
              <section className={css.card} aria-label="全天时间轴">
                <h2>
                  <CalendarDays size={20} />
                  全天时间轴
                </h2>
                {!rows.length && <p>这一天暂无安排或记录。</p>}
                {rows.map((r) => (
                  <article
                    key={r.id}
                    className={css.slot}
                    data-category={
                      r.course ? 'course' : r.id.startsWith('plan') ? 'plan' : 'record'
                    }
                  >
                    <small>
                      {timeOf(r.start)} – {r.end === start + DAY ? '24:00' : timeOf(r.end)} ·{' '}
                      {r.type}
                    </small>
                    <b>
                      {r.title}
                      {r.course?.room ? ' · ' + r.course.room : ''}
                    </b>
                    {r.link && <Link to={r.link}>查看记录</Link>}
                    {r.conflict && <small role="alert">与上课或路程冲突，请预览调整。</small>}
                    {r.course && (
                      <div className={css.row}>
                        <button
                          className="secondary"
                          onClick={() => edit({ kind: 'edit', original: r.course })}
                        >
                          {r.course.repeat === 'once' ? '编辑课程' : '编辑全部'}
                        </button>
                        {r.course.repeat !== 'once' && (
                          <>
                            <button
                              className="secondary"
                              onClick={() => edit({ kind: 'move', original: r.course })}
                            >
                              单次调课
                            </button>
                            <button className="secondary" onClick={() => skip(r.course!, date)}>
                              本次停课
                            </button>
                          </>
                        )}
                        <ConfirmButton
                          label="删除课程"
                          message="删除这门课程及其所有重复安排？已保存的活动记录会保留。"
                          confirm={() => remove(r.course!)}
                        />
                      </div>
                    )}
                  </article>
                ))}
              </section>
              <details className={css.card}>
                <summary>全部课程 · {table.courses.length}</summary>
                {table.courses.map((c) => (
                  <article key={c.id} className={css.slot}>
                    <b>
                      {c.title} · {repeats[c.repeat]}
                    </b>
                    <small>
                      {c.date} 起 · {c.start}–{c.end}
                    </small>
                    <div className={css.row}>
                      <button
                        className="secondary"
                        onClick={() => edit({ kind: 'edit', original: c })}
                      >
                        编辑
                      </button>
                      <ConfirmButton
                        label="删除"
                        message="删除这门课的所有安排？"
                        confirm={() => remove(c)}
                      />
                    </div>
                    {c.skip.map((d) => (
                      <button
                        className="secondary"
                        key={d}
                        onClick={() => {
                          const restored = {
                            ...table,
                            courses: table.courses.map((v) =>
                              v.id === c.id ? { ...v, skip: v.skip.filter((s) => s !== d) } : v,
                            ),
                          }
                          const issue = tableIssue(restored)
                          if (issue) window.alert(issue)
                          else save(restored)
                        }}
                      >
                        恢复 {d} 原课次
                      </button>
                    ))}
                  </article>
                ))}
              </details>
            </>
          )}
        </div>
        <aside className={css.stack}>
          <FreeTime table={table} now={now} />
          <ReminderSwitch type="course" />
          {date === today && (
            <>
              <PlannerLink />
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
              <button className="secondary" onClick={() => open({ mode: 'health' })}>
                {plan ? '编辑今日健康计划' : '制定今日健康计划'}
              </button>
              {plan && (
                <PlanTime key={JSON.stringify([plan, table])} plan={plan} table={table} now={now} />
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
