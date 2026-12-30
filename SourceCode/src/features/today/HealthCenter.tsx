import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  CalendarDays,
  ChevronRight,
  Footprints,
  HeartPulse,
  ListChecks,
  Moon,
  NotebookPen,
  ScrollText,
  Sprout,
  Timer,
  type LucideIcon,
} from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { trendDays, goalsAt } from '../../domain/selectors/progress'
import { dayKey } from '../../domain/time'
import { midnight, weekday } from '../../domain/timetable'
import { Ask, useAssistant } from '../ai/Assistant'
import { CampusHeader } from '../../ui/Campus'
import campus from '../../ui/Campus.module.css'
import css from './HealthCenter.module.css'

const source = { fromHealth: true }
const metrics = [
  ['breaks', '学习间歇', '次', Timer],
  ['move', '运动', '分钟', Footprints],
  ['sleep', '睡眠', '小时', Moon],
] as const
function display(value: number | null, metric: (typeof metrics)[number][0]) {
  if (value === null) return '—'
  const n = value / (metric === 'sleep' ? 3600 : metric === 'move' ? 60 : 1)
  return n > 0 && n < 0.1 ? '<0.1' : String(Math.round(n * 10) / 10)
}
function Archive({ date }: { date: string }) {
  const { state } = useApp()
  const days = useMemo(() => trendDays(state, midnight(date)), [date, state])
  const recorded = days.some((d) => Object.values(d.values).some((v) => v !== null))
  return (
    <section className={css.archive} aria-label="健康档案">
      <div className={css.title}>
        <h2>
          <HeartPulse size={21} />
          近七天
        </h2>
        <Link to="/today/trends" state={source}>
          健康趋势
          <ChevronRight size={16} />
        </Link>
      </div>
      {!recorded ? (
        <>
          <p>近七天还没有学习间歇、运动或睡眠记录。可以从今天开始记。</p>
          <div className={css.start}>
            <Link to="/study">
              <Timer size={18} />
              去学习
            </Link>
            <Link to="/move" state={{ panel: 'trends', date, search: '?day=' + date }}>
              <Footprints size={18} />
              补记运动
            </Link>
            <Link to="/sleep">
              <Moon size={18} />
              补记睡眠
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className={css.grid}>
            <div className={css.axis}>
              <small>日期</small>
              {metrics.map(([key, label, unit, Icon]) => (
                <span key={key}>
                  <Icon size={17} />
                  <span>
                    {label}
                    <small>{unit}</small>
                  </span>
                </span>
              ))}
            </div>
            {days.map(({ date: d, values }) => (
              <Link
                key={d}
                to={'/today/trends?day=' + d}
                state={source}
                data-current={d === date}
                aria-label={
                  d +
                  ' ' +
                  metrics
                    .map(
                      ([k, label, unit]) =>
                        label + (values[k] === null ? '未记录' : display(values[k], k) + unit),
                    )
                    .join(' ')
                }
              >
                <small>
                  {d === date ? '今天' : '周' + '一二三四五六日'[weekday(d)]}
                  <b>{Number(d.slice(-2))}</b>
                </small>
                {metrics.map(([k]) => (
                  <span key={k} data-missing={values[k] === null}>
                    {display(values[k], k)}
                  </span>
                ))}
              </Link>
            ))}
          </div>
          <small>— 表示未记录。选择日期查看当天明细。</small>
        </>
      )}
    </section>
  )
}
type EntryProps = {
  icon: LucideIcon
  title: string
  hint: string
  to?: string
  panel?: string
  action?: () => void
}
function Entry({ icon: Icon, title, hint, to, panel, action }: EntryProps) {
  const inner = (
    <>
      <span className={css.icon}>
        <Icon size={21} />
      </span>
      <span className={css.text}>
        <b>{title}</b>
        <small>{hint}</small>
      </span>
      <ChevronRight size={17} />
    </>
  )
  return to ? (
    <Link className={css.entry} to={to} state={panel ? { panel } : source}>
      {inner}
    </Link>
  ) : (
    <button className={css.entry} onClick={action}>
      {inner}
    </button>
  )
}
export default function HealthCenter() {
  const { state } = useApp()
  const { open } = useAssistant()
  const now = useNow()
  const date = dayKey(now)
  const plan = state.healthPlan?.date === date ? state.healthPlan : undefined
  const sleep = state.preferences.sleepTarget
  const goal = goalsAt(state, now)
  return (
    <div className={campus.page}>
      <CampusHeader title="健康中心" now={now} />
      <Archive date={date} />
      <div className={css.groups}>
        <section className={css.group}>
          <h2>计划与回顾</h2>
          <Entry
            icon={Activity}
            title="健康成长报告"
            hint="近 7 天和 30 天的变化与活动感受"
            to="/today/report"
          />
          <Entry
            icon={CalendarDays}
            title="杉团每日规划"
            hint="避开课程与路程，调整待办时间"
            to="/agent/day"
          />
          <Entry
            icon={ScrollText}
            title="每日复盘"
            hint="对照计划、实际记录和手动勾选"
            to="/agent/review"
          />
          <Entry
            icon={Sprout}
            title="杉团眼中的我"
            hint="核对近 14 天的记录与目标"
            to="/agent/portrait"
          />
          <Entry
            icon={ListChecks}
            title="AI 健康计划"
            hint={
              plan
                ? '今日已勾选 ' + plan.done.length + ' / ' + plan.steps.length + ' 项'
                : '和杉团安排今天的学习、运动与休息'
            }
            action={() => open({ mode: 'health' })}
          />
          <Entry
            icon={CalendarDays}
            title="全天日程"
            hint="管理课表、查空档与调整计划"
            to="/today/schedule"
          />
          <Entry
            icon={NotebookPen}
            title="情绪日历"
            hint="心情日记与学习压力记录"
            to="/today/mood"
          />
          <Entry
            icon={ScrollText}
            title="每周健康回顾"
            hint="查看周报、建议与个人反馈"
            to="/today/weekly"
          />
        </section>
        <section className={css.group}>
          <h2>我的目标</h2>
          <Entry
            icon={Sprout}
            title={state.habits.length ? '我的健康习惯' : '培养一个习惯'}
            hint="设置目标，点亮习惯日历"
            to="/today/habits"
          />
          <Entry
            icon={Activity}
            title="运动目标"
            hint={
              goal
                ? (goal.paused ? '已暂停 · ' : '') +
                  '每周 ' +
                  goal.current.target +
                  (goal.current.unit === 'count' ? ' 次' : ' 分钟')
                : '按运动次数或累计时长设定周目标'
            }
            to="/move"
            panel="goal"
          />
          <Entry
            icon={Moon}
            title="作息目标"
            hint={sleep ? sleep.bed + ' 入睡 · ' + sleep.wake + ' 起床' : '设置入睡和起床时间'}
            to="/rest/rhythm"
            panel="sleepGoal"
          />
          <div className={css.ask}>
            <Ask mode="chat" label="问问杉团" />
          </div>
        </section>
      </div>
    </div>
  )
}
