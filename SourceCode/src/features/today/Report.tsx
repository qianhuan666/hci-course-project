import { useEffect, useMemo } from 'react'
import { Moon, Footprints, BookOpen, ArrowLeft, ChevronRight, type LucideIcon } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useApp, useNow } from '../../app/state'
import { growthReport, type ReportMetric } from '../../domain/selectors/growthReport'
import { dayKey, timeOf, timerText } from '../../domain/time'
import { midnight, DAY } from '../../domain/timetable'
import { CampusHeader } from '../../ui/Campus'
import { FeedbackPrompt } from '../../ui/Feedback'
import { coachGrowth, coached } from '../../domain/selectors/coachGrowth'
import { labels, ConfirmButton } from '../../ui/common'
import campus from '../../ui/Campus.module.css'
import base from './Growth.module.css'
import css from './Report.module.css'

const metrics = [
  ['sleep', '平均睡眠', '按醒来日期合并分段睡眠，午休单列。', Moon],
  ['walk', '校园步行', '已确认的步行，含本人补记。', Footprints],
  ['breaks', '学习间歇', '按确认时间统计，关联多个活动只计一次。', BookOpen],
] as const
type Metric = (typeof metrics)[number][0]
type Result = ReturnType<typeof growthReport>
const stamp = (at: number) => dayKey(at) + ' ' + timeOf(at)
const duration = (n: number) => Math.floor(n / 60) + ' 小时 ' + (n % 60) + ' 分'
function value(name: Metric, m: ReportMetric) {
  if (m.value === null) return '未记录'
  return name === 'sleep' ? duration(m.value) : m.value + ' 次'
}
function Coverage({ metric, start, days }: { metric: ReportMetric; start: string; days: number }) {
  const dates = new Set(metric.rows.map((r) => dayKey(r.at)))
  const first = midnight(start)
  return (
    <div className={css.coverage} aria-hidden="true">
      {Array.from({ length: days }, (_, i) => {
        const date = dayKey(first + i * DAY)
        return (
          <i
            key={date}
            data-lit={dates.has(date)}
            title={date + (dates.has(date) ? ' 有记录' : ' 未记录')}
          />
        )
      })}
    </div>
  )
}

function Comparison({
  report,
  name,
  title,
  rule,
  Icon,
  days,
}: {
  report: Result
  name: Metric
  title: string
  rule: string
  Icon: LucideIcon
  days: number
}) {
  const { current, previous, change } = report
  const delta = change(name)
  const { search } = useLocation()
  const origin = { panel: 'report', search }
  const { state } = useApp()
  const kinds = useMemo(
    () => new Map(state.activities.map((a) => [a.id, a.kind])),
    [state.activities],
  )
  const sleep = name === 'sleep'
  const entries = [current, previous]
  if (!current[name].days && !previous[name].days)
    return (
      <section className={base.card} aria-label={title}>
        <h2>
          <Icon size={20} />
          {title}
        </h2>
        <b>两期均未记录</b>
        <small>{rule}</small>
      </section>
    )
  return (
    <section className={base.card} aria-label={title}>
      <h2>
        <Icon size={20} />
        {title}
      </h2>
      <div className={css.periods}>
        {entries.map((p, i) => {
          const item = p[name]
          return (
            <div key={p.start}>
              <small>
                {i ? '上期' : '本期'} ·{' '}
                {item.days
                  ? item.days + (sleep ? ' 晚 · ' + item.rows.length + ' 段' : ' 天')
                  : '暂无样本'}
              </small>
              <b>{value(name, item)}</b>
              <Coverage metric={item} start={p.start} days={days} />
            </div>
          )
        })}
      </div>
      <div className={css.change}>
        {delta === null
          ? '样本不足，暂不比较'
          : delta === 0
            ? '与上期记录相同'
            : (sleep ? '平均时长' : '记录次数') +
              '比上期' +
              (delta > 0 ? '多 ' : '少 ') +
              Math.abs(delta) +
              (sleep ? ' 分钟' : ' 次')}
      </div>
      <small>{rule}</small>
      {current[name].days + previous[name].days > 0 && (
        <details className={css.sources}>
          <summary>查看{title}来源</summary>
          {entries.map(
            (p, i) =>
              p[name].days > 0 && (
                <div key={p.start}>
                  <small>
                    {i ? '上期' : '本期'} · {p.start} 至 {p.end}
                  </small>
                  {p[name].rows.map((r) => (
                    <article key={r.id}>
                      <span>
                        {stamp(r.at)} · {sleep ? duration(Math.round(r.value / 60000)) : r.detail}
                      </span>
                      {r.links.map((id) => (
                        <Link
                          key={id}
                          state={origin}
                          to={
                            sleep
                              ? '/sleep?id=' + encodeURIComponent(id)
                              : '/records/' + encodeURIComponent(id)
                          }
                        >
                          {sleep ? '查看睡眠' : labels[kinds.get(id)!]}
                          <ChevronRight size={16} />
                        </Link>
                      ))}
                    </article>
                  ))}
                </div>
              ),
          )}
        </details>
      )}
    </section>
  )
}
function CoachGrowth({ summary }: { summary: ReturnType<typeof coachGrowth> }) {
  const { send } = useApp()
  const { search } = useLocation()
  const { rows, adjustments, breaks, weekly, shoulders, days } = summary
  const full = shoulders.filter(({ activity: a }) =>
    a.campusSession
      ? a.campusSession.segments.every((p) => p.result === 'done')
      : a.count !== null && a.count >= 9,
  ).length
  return (
    <section className={base.card} id="coach-growth" aria-label="杉团成长记">
      <div className={css.bar}>
        <h2>杉团成长记</h2>
        <Link to="/move/studio">去体感练习室</Link>
      </div>
      <b>{days ? '本期陪练 ' + days + ' 天' : '本期暂无陪练记录'}</b>
      <small>按已确认且有时长的练习日期累计，同一天只记一次。休息不会清零。</small>
      <div className={css.groups}>
        <span>近 7 天活动 · {weekly ? weekly + ' 次' : '暂无记录'}</span>
        <span>间歇主动放松 · {breaks ? breaks + ' 次' : '暂无记录'}</span>
        <span>
          肩颈跟练 ·{' '}
          {shoulders.length
            ? shoulders.length +
              ' 次' +
              (shoulders.some((r) => r.activity.campusSession || r.activity.count !== null)
                ? '，完整跟练 ' + full + ' 次'
                : '，未记录次数')
            : '暂无记录'}
        </span>
        <span>
          坐姿提醒后自报调整 · {adjustments.length ? adjustments.length + ' 次' : '暂无记录'}
        </span>
      </div>
      {!!rows.length && (
        <details className={css.sources}>
          <summary>查看活动与陪练明细</summary>
          <small>
            不含离屏短休和午休。同一学习间歇内的多次活动合计为一次主动放松。次数以本人确认为准。
          </small>
          {rows.map(({ activity: a, at, before, after }) => (
            <article key={a.id}>
              <span>
                {stamp(at)} · {a.name && a.kind === 'other' ? a.name : labels[a.kind]}
                {a.breakId ? ' · 学习间歇' : ''}
                {coached(a) &&
                  (a.count === null
                    ? ' · 未识别或仅计时'
                    : a.kind === 'stretch'
                      ? ' · 确认完成 ' + a.count / 3 + ' / 3 步'
                      : ' · 确认 ' + a.count + ' 次')}
                <br />
                {before ?? '未填开始感受'} → {after ?? '未填结束感受'}
              </span>
              <Link state={{ panel: 'report', search }} to={'/records/' + encodeURIComponent(a.id)}>
                核对记录
              </Link>
            </article>
          ))}
        </details>
      )}
      {!!adjustments.length && (
        <details className={css.sources}>
          <summary>查看坐姿调整记录</summary>
          {adjustments.map(({ study, at }) => (
            <article key={study.id + '-' + at}>
              <span>
                {stamp(at)} · {study.title}
              </span>
              <ConfirmButton
                label="删除调整记录"
                message="删除本次自报调整？不影响学习计时。"
                confirm={() => send({ type: 'adjustment', studyId: study.id, remove: at })}
              />
            </article>
          ))}
        </details>
      )}
    </section>
  )
}
function CampusSummary({ start, end }: { start: string; end: string }) {
  const { state } = useApp()
  const { search } = useLocation()
  const rows = state.activities.filter((a) => {
    const key = dayKey(a.endedAt ?? a.createdAt)
    return a.status === 'confirmed' && a.campusSession && key >= start && key <= end
  })
  if (!rows.length) return null
  const list = (name: string) => rows.filter((a) => a.actualSec && a.campusSession?.module === name)
  const time = (name: string) => timerText(list(name).reduce((n, a) => n + (a.actualSec ?? 0), 0))
  const ratings = list('stretch')
    .map((a) => a.campusSession!)
    .filter((c) => Number(c.before) > 0 && Number(c.after) > 0)
  return (
    <section id="campus-summary" aria-label="校园练习" className={base.card}>
      <div className={css.bar}>
        <h2>校园练习</h2>
        <Link to="/rest/grove">探索杉境</Link>
      </div>
      <div className={css.groups}>
        <span>杉境舒展 · {list('stretch').length} 次</span>
        <span>雪境呼吸 · {time('breathe')}</span>
        <span>校园唤醒 · {list('wake').length} 次</span>
        <span>原地活动 · {time('walk')}</span>
      </div>
      {ratings.length > 0 && (
        <small>
          肩颈自评 · {ratings.length} 次有前后记录，其中{' '}
          {ratings.filter((c) => Number(c.after) < Number(c.before)).length}{' '}
          次自报紧绷感降低。仅代表个人感受。
        </small>
      )}
      <details className={css.sources}>
        <summary>查看校园练习明细 · {rows.length} 条</summary>
        {rows.map((a) => (
          <article key={a.id}>
            <Link state={{ panel: 'report', search }} to={'/records/' + encodeURIComponent(a.id)}>
              {stamp(a.endedAt ?? a.createdAt)} · {a.name} · {timerText(a.actualSec ?? 0)}{' '}
              {a.campusSession?.after && ' · 自评 ' + a.campusSession.after}
            </Link>
          </article>
        ))}
      </details>
    </section>
  )
}
export default function Report() {
  const { state } = useApp()
  const now = useNow()
  const [params, set] = useSearchParams()
  const { search, state: origin } = useLocation()
  const days = params.get('days') === '30' ? 30 : 7
  const report = growthReport(state, now, days)
  const { current, previous } = report
  const summary = coachGrowth(state, current, now)
  const hasData =
    current.sleep.days +
      current.breaks.days +
      current.recovery.length +
      summary.adjustments.length >
    0
  const prior = params.get('feedback') === 'previous'
  const feedback = prior ? previous : current
  const answered = feedback.recovery.reduce((sum, g) => sum + g.answered, 0)
  const from = params.get('from')
  useEffect(() => {
    if (from === 'grove')
      document.getElementById('campus-summary')?.scrollIntoView({ block: 'center' })
    if (from === 'move' && !origin?.action)
      document.getElementById('coach-growth')?.scrollIntoView({ block: 'center' })
  }, [from, origin?.action])
  const back =
    from === 'grove'
      ? '/rest/grove'
      : from === 'move'
        ? '/move'
        : from === 'agent'
          ? '/agent'
          : from === 'review'
            ? '/agent/review'
            : '/health'
  return (
    <div className={campus.page}>
      <CampusHeader title="健康成长报告" now={now} />
      <div className={css.bar}>
        <Link to={back}>
          <ArrowLeft size={16} />
          返回
          {from === 'grove'
            ? '杉境'
            : from === 'move'
              ? '运动'
              : from === 'agent'
                ? ' AI 杉团'
                : from === 'review'
                  ? '每日复盘'
                  : '健康中心'}
        </Link>
        <div className={css.range} role="group" aria-label="报告周期">
          {([7, 30] as const).map((n) => (
            <button
              key={n}
              aria-pressed={days === n}
              onClick={() => {
                const next = new URLSearchParams(params)
                next.set('days', String(n))
                next.delete('feedback')
                set(next, { replace: true, state: null })
              }}
            >
              近 {n} 天
            </button>
          ))}
        </div>
      </div>
      {origin?.panel === 'report' && origin.action && (
        <p role="status">
          {origin.action === 'deleted' ? '已删除记录' : '记录已更新'}，报告已重新计算。
        </p>
      )}
      <section className={base.hero}>
        <strong>
          {!hasData
            ? '这段时间还没有相关记录'
            : current.sleep.days
              ? '近 ' +
                days +
                ' 天记录了 ' +
                current.sleep.days +
                ' 晚睡眠，平均每晚 ' +
                duration(current.sleep.value!)
              : '近 ' +
                days +
                ' 天记录了 ' +
                current.recovery.reduce((n, g) => n + g.rows.length, 0) +
                ' 次活动' +
                (summary.adjustments.length
                  ? '，自报坐姿调整 ' + summary.adjustments.length + ' 次'
                  : '')}
        </strong>
        <div className={css.bar}>
          <span>
            本期 {current.start} 至 {current.end}
          </span>
          <span>
            上期 {previous.start} 至 {previous.end}
          </span>
        </div>
        <small>
          本期含今天，截至 {timeOf(now)}。空白日不计为零。两期各有至少 3
          天记录才比较，色块按日期从左到右显示记录日。
        </small>
        {!hasData && (
          <div className={css.links}>
            <Link to="/sleep" state={{ panel: 'report', search }}>
              补记睡眠
            </Link>
            <Link to="/move" state={{ panel: 'report', search }}>
              补记步行
            </Link>
          </div>
        )}
      </section>
      <FeedbackPrompt />
      <div className={css.columns} key={days}>
        {metrics.map(([name, title, rule, Icon]) => (
          <Comparison
            key={name}
            name={name}
            title={title}
            rule={rule}
            Icon={Icon}
            days={days}
            report={report}
          />
        ))}
      </div>
      <CampusSummary start={current.start} end={current.end} />
      <CoachGrowth summary={summary} />
      <section className={base.card} aria-label="活动后的感受">
        <div className={css.bar}>
          <h2>哪些活动后，我感觉好些了？</h2>
          {(previous.recovery.length > 0 || prior) && (
            <div role="group" className={css.range} aria-label="感受周期">
              {['本期', '上期'].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={prior === !!i}
                  onClick={() => {
                    const next = new URLSearchParams(params)
                    if (i) next.set('feedback', 'previous')
                    else next.delete('feedback')
                    set(next, { replace: true, state: null })
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        <small>
          {feedback.start} 至 {feedback.end}，按活动结束日汇总已确认记录。
          {answered
            ? '统计“舒服些了”和“精神多了”的次数，仅代表本人自评。'
            : '还没有活动后自评。感受可以跳过，也可以在活动明细里补填。'}
        </small>
        <div className={css.groups} key={feedback.start}>
          {feedback.recovery.map((g) => (
            <details key={g.kind} className={css.sources}>
              <summary>
                <b>{labels[g.kind]}</b> · {g.rows.length} 次，覆盖 {g.days} 天
                <span>
                  {g.answered
                    ? '填写 ' + g.answered + ' 次，其中 ' + g.better + ' 次感觉好些了'
                    : '未填写感受'}
                </span>
              </summary>
              {g.rows.map(({ activity: a, at, before, after }) => (
                <article key={a.id}>
                  <span>
                    {stamp(at)}
                    <br />
                    {before && '开始前 · ' + before + ' → '}
                    {after ? '结束后 · ' + after : '未填写结束后感受'}
                  </span>
                  <Link
                    state={{ panel: 'report', search }}
                    to={'/records/' + encodeURIComponent(a.id)}
                  >
                    查看与修改
                    <ChevronRight size={16} />
                  </Link>
                </article>
              ))}
            </details>
          ))}
        </div>
        <div className={css.links}>
          <Link to="/today/weekly">每周健康回顾</Link>
          <Link to="/today/trends">数据趋势</Link>
        </div>
      </section>
    </div>
  )
}
