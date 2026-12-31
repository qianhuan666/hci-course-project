import { Ask } from '../ai/Assistant'
import { isAndroid, ReminderSwitch } from '../../app/AndroidReminders'
import { Breathing } from './Breathing'
import home from './Home.module.css'
import { startOfWeek } from '../../domain/selectors/progress'
import {
  ChevronDown,
  BedDouble,
  Wind,
  NotebookPen,
  CircleCheck,
  ChartNoAxesColumn,
  History,
} from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlarmClock,
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  ChevronRight,
  Clock3,
  MoonStar,
  PencilLine,
  Play,
} from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { currentActivity, currentStudy, dailySummary } from '../../domain/selectors'
import { campusTime, dayKey, localInput, timeOf, timerText } from '../../domain/time'
import { validSleepPoint } from '../../domain/rules/rest'
import { sleepConflict, conflictMessage } from '../../domain/selectors/conflicts'
import { ConflictLink } from '../../ui/ConflictLink'
import { relaxAnswers, type SleepRecord } from '../../domain/model'
import { Missing, Ongoing } from '../../ui/common'
import { RestSound } from '../../ui/Session'
import { useLaunch } from '../../ui/useLaunch'
import { BeforeFeeling } from '../../ui/Feedback'
import { DeleteRecord, useRecordReturn } from '../../ui/RecordActions'
import { SoundEntry } from './SoundPlayer'
import { MorningCard } from '../../ui/Morning'
import { RestScene } from '../../ui/RestScene'
import styles from '../../ui/RestScene.module.css'

const day = 86400000
function when(now: number, at: number) {
  return (dayKey(at) === dayKey(now) ? '今天 ' : '明天 ') + timeOf(at)
}

function NapSetup({ now }: { now: number }) {
  const launch = useLaunch()
  const { state } = useApp()
  const [before, setBefore] = useState<string>()
  const [minutes, setMinutes] = useState('20')
  const [custom, setCustom] = useState(false)
  const [fixed, setFixed] = useState(false)
  const [wake, setWake] = useState(() => timeOf(now + 20 * 60000))
  const deadline = nextTime(now, wake)
  const valid = fixed
    ? deadline > now && deadline - now <= 180 * 60000
    : Number.isInteger(Number(minutes)) && Number(minutes) >= 1 && Number(minutes) <= 180
  return (
    <form
      className={styles.card + ' ' + home.nap}
      onSubmit={(e) => {
        e.preventDefault()
        if (valid)
          launch(
            'nap',
            fixed ? Math.ceil((deadline - now) / 60000) : Number(minutes),
            before,
            fixed ? { deadline } : undefined,
          )
      }}
    >
      {fixed ? (
        <>
          <label>
            最晚起身时间
            <input type="time" required value={wake} onChange={(e) => setWake(e.target.value)} />
          </label>
          {valid ? (
            <p className={styles.note}>{when(now, deadline)} 到点，不暂停或延长。</p>
          ) : (
            <p role="alert">请选择未来 3 小时内的起身时间。</p>
          )}
        </>
      ) : (
        <>
          <div className={styles.line}>
            <label htmlFor="minutes">
              <AlarmClock size={19} />
              午休时长
            </label>
            <small>
              {valid
                ? '预计 ' + when(now, now + Number(minutes) * 60000) + ' 结束'
                : '请输入 1–180 分钟'}
            </small>
          </div>
          <div className={styles.presets}>
            {[15, 20, 30].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={!custom && minutes === String(n)}
                onClick={() => {
                  setMinutes(String(n))
                  setCustom(false)
                }}
              >
                {n} 分钟
              </button>
            ))}
            <input
              type="number"
              name="minutes"
              id="minutes"
              aria-label="午休时长（分钟）"
              min="1"
              max="180"
              inputMode="numeric"
              placeholder="自定义"
              required={custom}
              value={custom ? minutes : ''}
              onChange={(e) => {
                setCustom(true)
                setMinutes(e.target.value)
              }}
            />
          </div>
        </>
      )}

      <div className={home.extras}>
        <SoundEntry compact />
        <details className={home.more}>
          <summary>
            更多设置 <ChevronDown size={16} />
          </summary>
          <div className={styles.switches}>
            <button type="button" aria-pressed={!fixed} onClick={() => setFixed(false)}>
              按时长
            </button>
            <button type="button" aria-pressed={fixed} onClick={() => setFixed(true)}>
              按起身时间
            </button>
          </div>

          {(!isAndroid || !state.preferences.napAlarm) && <RestSound />}
          <BeforeFeeling value={before} onChange={setBefore} />
        </details>
      </div>
      <ReminderSwitch type="nap" />
      <button className={styles.primary} disabled={!valid}>
        <Play size={17} fill="currentColor" />
        开始午休
      </button>
      {!isAndroid && (
        <small className={home.warning}>网页可能被系统暂停，锁屏请另设系统闹钟。</small>
      )}
    </form>
  )
}

function QuietStatus({ now }: { now: number }) {
  const { state, send } = useApp()
  const last = state.windDowns[0]
  if (!last || last.quietUntil <= now) return null
  return (
    <section className={styles.quiet}>
      <span>
        <BellOff size={17} />
        已静音至{when(now, last.quietUntil)}
      </span>
      <button onClick={() => send({ type: 'endQuiet', windDownId: last.id })}>恢复提醒</button>
    </section>
  )
}

function SleepWeek({ now }: { now: number }) {
  const { state } = useApp()
  const [offset, setOffset] = useState(0)
  const end = now - offset * 7 * day
  const dates = Array.from({ length: 7 }, (_, i) => dayKey(end - (6 - i) * day))
  return (
    <section id="sleep-week" className={styles.card} aria-label="睡眠周视图">
      <div className={styles.line}>
        <h2>睡眠周视图</h2>
        <Link className={styles.back} to={'/rest/rhythm?end=' + dayKey(end)}>
          作息规律 <ChevronRight size={17} />
        </Link>
        <small>
          {dates[0]} 至 {dates[6]}
        </small>
      </div>
      <div className={styles.week}>
        {dates.map((date) => {
          const rows = state.sleep.filter((r) => dayKey(r.awakeAt) === date)
          const minutes = rows.reduce((sum, r) => sum + (r.awakeAt - r.asleepAt) / 60000, 0)
          return (
            <Link
              key={date}
              to={'/rest/rhythm?end=' + dayKey(end) + '&day=' + date}
              aria-label={'查看或补记 ' + date}
            >
              <b>
                {rows.length
                  ? Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
                  : '—'}
              </b>
              <div className={styles.rail}>
                <span style={{ height: Math.min(100, (minutes / 720) * 100) + '%' }} />
              </div>
              <small>{date.slice(5).replace('-', '/')}</small>
            </Link>
          )
        })}
      </div>
      <div className={styles.line}>
        <button className="secondary" onClick={() => setOffset(offset + 1)}>
          前七天
        </button>
        <button className="secondary" disabled={!offset} onClick={() => setOffset(offset - 1)}>
          后七天
        </button>
      </div>
      <p>按醒来日汇总，单位为小时和分钟。横线表示没有记录，不含午休。</p>
    </section>
  )
}
function CloseSchedule() {
  const { state, send } = useApp()
  const time = state.preferences.closeTime
  return (
    <details className={styles.card}>
      <summary>睡前收尾提醒 · {time || '未设置'}</summary>
      <div className={styles.line}>
        <label>
          每日收尾时间
          <input
            type="time"
            value={time ?? ''}
            onChange={(e) =>
              send({ type: 'preferences', patch: { closeTime: e.target.value || undefined } })
            }
          />
        </label>
        {time && (
          <button
            className="secondary"
            onClick={() => send({ type: 'preferences', patch: { closeTime: undefined } })}
          >
            关闭收尾提醒
          </button>
        )}
      </div>
      <p>收尾后当日不再提示。可在设置中开启系统通知。</p>
      {time && <ReminderSwitch type="bed" />}
    </details>
  )
}
function RelaxHistory() {
  const { state, send } = useApp()
  if (!state.relaxations.length) return null
  return (
    <details className={styles.card}>
      <summary>睡前放松感受 · {state.relaxations.length} 次</summary>
      <p>可在醒来后补填。这里只记录放松体验，实际睡眠另行填写。</p>
      {state.relaxations.map((r) => (
        <div key={r.id}>
          <p>
            {dayKey(r.createdAt)} {timeOf(r.createdAt)} · {r.routine} · {r.answer ?? '未填写'}
          </p>
          <div className="row" role="group" aria-label="放松后的感受">
            {relaxAnswers.map((a) => (
              <button
                className={r.answer === a ? styles.primary : 'secondary'}
                key={a}
                aria-pressed={r.answer === a}
                onClick={() => send({ type: 'relaxFeedback', id: r.id, answer: a })}
              >
                {a}
              </button>
            ))}
            {r.answer && (
              <button
                className="secondary"
                onClick={() => send({ type: 'relaxFeedback', id: r.id })}
              >
                清除感受
              </button>
            )}
          </div>
        </div>
      ))}
    </details>
  )
}
function duration(seconds: number | undefined) {
  if (seconds === undefined) return '待记录'
  if (seconds > 0 && seconds < 60) return '不足1分'
  const m = Math.floor(seconds / 60)
  return m < 60 ? m + '分钟' : Math.floor(m / 60) + '小时' + (m % 60 ? (m % 60) + '分' : '')
}
const choices = [
  ['nap', '午休小憩', '定时休息', BedDouble],
  ['breath', '呼吸放松', '呼吸引导', Wind],
  ['close', '睡前收尾', '留便签，暂停提醒', MoonStar],
  ['sleep', '记录睡眠', '核对作息', NotebookPen],
] as const

export function Rest() {
  const [params] = useSearchParams()
  const { state } = useApp()
  const now = useNow()
  const activity = currentActivity(state)
  const last = state.windDowns[0]
  const quiet = last && last.quietUntil > now
  const summary = dailySummary(state, now)
  const [initialPanel] = useState(() => {
    const clock = timeOf(now)
    if (clock < '06:00' || clock >= '20:30') return 'close'
    if (clock < '10:00') return 'sleep'
    if (clock < '14:30') return 'nap'
    return 'breath'
  })
  const panel = choices.find(([id]) => params.get('panel') === id)?.[0] ?? initialPanel
  const naps = summary.activities.filter((a) => a.kind === 'nap')
  const title = quiet
    ? '好好休息吧'
    : panel === 'close'
      ? '准备睡了吗？'
      : panel === 'sleep'
        ? '昨晚睡得好吗？'
        : panel === 'breath'
          ? '慢慢呼吸，放松一下'
          : '歇一会儿吧'
  if (activity?.kind === 'nap') return <Navigate replace to={'/nap/' + activity.id} />

  const weekStart = startOfWeek(now)
  const nights = state.sleep.filter((r) => r.awakeAt >= weekStart && r.awakeAt <= now)
  const days = new Set(nights.map((r) => dayKey(r.awakeAt))).size
  const avg = days
    ? nights.reduce((sum, r) => sum + (r.awakeAt - r.asleepAt) / 1000, 0) / days
    : undefined
  const stats = (
    <div className={home.stats} role="group" aria-label="休息概览">
      <div>
        昨夜睡眠<strong>{duration(summary.sleep.length ? summary.sleepSec : undefined)}</strong>
      </div>
      <div>
        今日午休
        <strong>
          {duration(
            naps.some((n) => n.actualSec !== null)
              ? naps.reduce((n, a) => n + (a.actualSec ?? 0), 0)
              : undefined,
          )}
        </strong>
      </div>
      <div>
        本周平均<strong>{duration(avg)}</strong>
      </div>
    </div>
  )
  return (
    <RestScene now={now} title="休息" heading={title} summary={stats}>
      <QuietStatus now={now} />
      <Ongoing />
      <div className={home.columns}>
        <div className={home.setup}>
          <div className={home.modes} role="group" aria-label="休息方式">
            {choices.map(([id, label, tip, Icon]) => (
              <Link
                key={id}
                to={'/rest?panel=' + id}
                replace
                aria-current={panel === id ? 'page' : undefined}
              >
                <Icon />
                <span>
                  <b>{label}</b>
                  <small>{id === 'sleep' && state.sleepDraft ? '继续填写睡眠草稿' : tip}</small>
                </span>
                {panel === id && <CircleCheck size={18} />}
              </Link>
            ))}
          </div>
          {panel === 'nap' &&
            (!activity ? <NapSetup now={now} /> : <p>请先结束正在计时的活动，再开始午休。</p>)}
          {panel === 'breath' && <Breathing inline />}
          {panel === 'close' && <WindDown inline />}
          {panel === 'sleep' && <SleepForm inline />}
          <Link className="secondary" to="/rest/grove">
            探索杉境 · 校园健康练习 →
          </Link>
          <div className={home.shortcuts}>
            <Link to="/rest/rhythm">
              <ChartNoAxesColumn size={17} />
              睡眠周报
            </Link>
            <button
              onClick={() =>
                document.getElementById('rest-history')?.scrollIntoView({ block: 'start' })
              }
            >
              <History size={17} />
              休息记录
            </button>
          </div>
        </div>
        <div id="rest-history" className={home.history}>
          <SleepWeek now={now} />
          {!naps.length && !state.sleep.length ? (
            <section className={styles.card}>
              <h2>最近记录</h2>
              <p>保存午休或睡眠后，可以在这里回看。</p>
            </section>
          ) : (
            <section className={styles.card}>
              <h2>最近记录</h2>
              {naps.map((a) => (
                <Link key={a.id} className={styles.entry} to={'/records/' + a.id}>
                  <span>今天 · 午休</span>
                  <b>{timerText(a.actualSec ?? 0)}</b>
                  <ChevronRight size={17} />
                </Link>
              ))}
              {state.sleep
                .slice()
                .sort((a, b) => b.awakeAt - a.awakeAt)
                .slice(0, 5)
                .map((s) => (
                  <Link className={styles.entry} key={s.id} to={'/sleep?id=' + s.id}>
                    <span>{dayKey(s.awakeAt).slice(5)} · 夜间睡眠</span>
                    <b>{timerText((s.awakeAt - s.asleepAt) / 1000)}</b>
                    <ChevronRight size={17} />
                  </Link>
                ))}
            </section>
          )}
        </div>
      </div>
      <CloseSchedule />
      <MorningCard date={dayKey(now)} />
      <RelaxHistory />
    </RestScene>
  )
}

function Back() {
  return (
    <Link to="/rest" className={styles.back}>
      <ArrowLeft size={17} />
      返回休息
    </Link>
  )
}

function nextTime(now: number, time: string) {
  const at = campusTime(dayKey(now) + 'T' + time)
  return at <= now ? at + day : at
}

export function WindDown({ inline = false }: { inline?: boolean } = {}) {
  const origin = useLocation().state
  const { state, saveRest, services } = useApp()
  const [failed, setFailed] = useState(false)
  const now = useNow()
  const navigate = useNavigate()
  const study = currentStudy(state)
  const last = state.windDowns[0]
  const quiet = last && last.quietUntil > now
  const [time, setTime] = useState('07:00')
  const until = nextTime(now, time)
  return (
    <RestScene
      inline={inline}
      title="睡前收尾"
      heading={quiet ? '夜间静音中' : '给明天留句话'}
      now={now}
    >
      {!inline && <QuietStatus now={now} />}
      {!currentActivity(state) && <Ask mode="day" label="生成今日复盘" />}
      {currentActivity(state) ? (
        <>
          <p>请先结束当前活动，再进行睡前收尾。</p>
          {!inline && <Ongoing />}
        </>
      ) : quiet ? (
        <div className={styles.card}>
          {last.note && !last.archived && <p className={styles.note}>明天继续 · {last.note}</p>}
          {origin?.relaxed && <p role="status">放松已完成，可在休息页补填感受。</p>}
          <p>醒来后，别忘了记录实际睡眠时间。</p>
          <Link className={styles.primary} to="/sleep">
            记录睡眠
          </Link>
        </div>
      ) : (
        <form
          className={styles.card + ' ' + home.wind}
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            const id = saveRest({
              type: 'closeDay',
              suggestionId: origin?.suggestionId,
              note: String(data.get('note')),
              quietUntil: nextTime(services.clock.now(), time),
            })
            if (!id) {
              setFailed(true)
              return
            }
            const relax =
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'relax'
            navigate(relax ? '/rest/relax' : '/today', {
              state: relax ? undefined : { restNotice: 'sleep' },
            })
          }}
        >
          {failed && <p role="alert">收尾尚未保存，请检查本机存储后重试。</p>}
          <div className={styles.fields}>
            <label>
              <span>
                <PencilLine size={18} />
                留一句给明天
              </span>
              <input
                name="note"
                maxLength={200}
                defaultValue={study?.note}
                placeholder="选填，例如，接着核对图 3"
              />
            </label>
            <label>
              <span>
                <Bell size={18} />
                恢复提醒时间
              </span>
              <input
                type="time"
                name="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </label>
          </div>
          {Number.isFinite(until) && (
            <p className={styles.note}>应用提醒将静音至{when(now, until)}，可在休息页提前恢复。</p>
          )}
          <div className={styles.bottom}>
            <p>{study ? '收尾会结束当前学习。' : ''}实际睡眠时间请在醒来后补记。</p>
            <button className={styles.primary}>
              <MoonStar size={18} />
              结束今天
            </button>
            <button value="relax" className="secondary">
              收尾并放松
            </button>
          </div>
        </form>
      )}
      {quiet && !currentActivity(state) && !study && (
        <Link className={styles.breathe} to="/rest/relax">
          <span>安静放松</span>
          <small>简短引导、呼吸或环境音</small>
          <ChevronRight size={18} />
        </Link>
      )}
      {quiet && <SoundEntry />}
      {quiet && !currentActivity(state) && (
        <Link className={styles.breathe} to="/rest/breathe" state={{ windDown: true }}>
          呼吸引导 · 静音放松
          <ChevronRight size={18} />
        </Link>
      )}
      {!inline && <Back />}
    </RestScene>
  )
}

export function Sleep() {
  const { state } = useApp()
  const [params] = useSearchParams()
  const id = params.get('id')
  const origin = useLocation().state
  const record = state.sleep.find((s) => s.id === id)
  if (id && !record) return <Missing to="/rest" />
  return <SleepForm key={id ?? origin?.date ?? 'new'} record={record} />
}

function SleepForm({ record, inline = false }: { record?: SleepRecord; inline?: boolean }) {
  const { state, saveRest } = useApp()
  const [failed, setFailed] = useState(false)
  const now = useNow()
  const back = useRecordReturn()
  const navigate = useNavigate()
  const origin = useLocation().state
  const requested = campusTime(origin?.date + 'T07:00')
  const dated =
    (origin?.panel === 'trends' || origin?.panel === 'rhythm') && Number.isFinite(requested)
  const initialDay = dated ? requested : now
  const draft = !record && !dated ? state.sleepDraft : undefined
  const [from, setFrom] = useState(() =>
    record
      ? localInput(record.asleepAt)
      : draft
        ? draft.asleepAt !== undefined
          ? localInput(draft.asleepAt)
          : ''
        : dayKey(initialDay - day) + 'T23:00',
  )
  const [to, setTo] = useState(() =>
    record
      ? localInput(record.awakeAt)
      : draft
        ? draft.awakeAt !== undefined
          ? localInput(draft.awakeAt)
          : ''
        : dayKey(initialDay) + 'T07:00',
  )
  const start = campusTime(from)
  const end = campusTime(to)
  const mins = (end - start) / 60000
  const validStart = validSleepPoint(start, now)
  const validEnd = validSleepPoint(end, now)
  const overlap =
    mins > 0 && validStart && validEnd
      ? sleepConflict(state, start, end, now, record?.id)
      : undefined
  const error =
    (from && !validStart) || (to && !validEnd)
      ? '入睡和醒来时间不能晚于现在，请核对日期和时间。'
      : !from || !to
        ? record || state.sleepDraft
          ? '请补全入睡和醒来时间。'
          : '请补全入睡和醒来时间，或先暂存一个时间点。'
        : !(mins > 0)
          ? '请核对日期，醒来时间需要晚于入睡时间。'
          : overlap
            ? conflictMessage(overlap)
            : ''
  return (
    <RestScene
      now={now}
      inline={inline}
      title="记录睡眠"
      morning
      heading={
        record
          ? '核对这次睡眠'
          : dated
            ? '补记 ' + dayKey(initialDay).slice(5) + ' 醒来的睡眠'
            : draft
              ? '继续填写睡眠草稿'
              : '昨晚睡得怎么样？'
      }
    >
      <form
        className={styles.card}
        onSubmit={(e) => {
          e.preventDefault()
          if (error) return
          const id = saveRest({
            type: 'saveSleep',
            asleepAt: start,
            awakeAt: end,
            recordId: record?.id,
          })
          if (!id) {
            setFailed(true)
            return
          }
          back(record?.id ?? 'sleep-' + id, 'updated')
        }}
      >
        <div className={styles.switches}>
          <button
            type="button"
            onClick={() => setFrom(dayKey(now - day) + 'T' + (from.slice(11) || '23:00'))}
          >
            昨晚入睡
          </button>
          <button
            type="button"
            onClick={() => setTo(dayKey(now) + 'T' + (to.slice(11) || '07:00'))}
          >
            今天醒来
          </button>
        </div>
        {dated && !record && state.sleepDraft && (
          <div className={styles.line}>
            <p>正在补记所选日期。另有一份睡眠草稿，补记其他时段不会清除它。</p>
            <Link to="/sleep">继续填写睡眠草稿</Link>
          </div>
        )}
        {draft && (
          <div className={styles.line}>
            已载入草稿，尚未计入睡眠
            <button
              type="button"
              className="secondary"
              onClick={() => {
                if (!saveRest({ type: 'saveDraft' })) {
                  setFailed(true)
                  return
                }
                setFrom(dayKey(now - day) + 'T23:00')
                setTo(dayKey(now) + 'T07:00')
              }}
            >
              清除草稿
            </button>
          </div>
        )}
        <div className={styles.fields}>
          <label>
            <span>
              <MoonStar size={18} />
              入睡时间
            </span>
            <input
              type="datetime-local"
              required
              max={localInput(now)}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            <span>
              <AlarmClock size={18} />
              醒来时间
            </span>
            <input
              type="datetime-local"
              required
              max={localInput(now)}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
        {!record && !state.sleepDraft && (
          <div className={styles.switches}>
            <button
              type="button"
              disabled={!validStart}
              onClick={() => {
                if (!saveRest({ type: 'saveDraft', asleepAt: start })) {
                  setFailed(true)
                  return
                }
                navigate('/rest', { replace: true })
              }}
            >
              只暂存入睡时间
            </button>
            <button
              type="button"
              disabled={!validEnd}
              onClick={() => {
                if (!saveRest({ type: 'saveDraft', awakeAt: end })) {
                  setFailed(true)
                  return
                }
                navigate('/rest')
              }}
            >
              只暂存醒来时间
            </button>
          </div>
        )}
        {failed && <p role="alert">作息尚未保存，输入已保留，请检查本机存储后重试。</p>}
        {error ? (
          <div role="alert">
            {error}
            {overlap && (
              <ConflictLink
                conflict={overlap}
                origin={overlap.kind === 'sleep' ? origin : undefined}
              />
            )}
          </div>
        ) : (
          <div className={styles.summary} role="status">
            <small>
              {dayKey(start)} {timeOf(start)} → {dayKey(end)} {timeOf(end)}
            </small>
            <Clock3 size={20} />
            <b>
              共 {Math.floor(mins / 60)} 小时 {mins % 60} 分钟
            </b>
            <span>计入 {dayKey(end)}</span>
          </div>
        )}
        <div className={styles.bottom}>
          <p>请按实际作息核对日期和时间，午休单独记录。</p>
          <button className={styles.primary} disabled={!!error}>
            <Check size={18} />
            保存作息
          </button>
        </div>
      </form>
      {record && <DeleteRecord record={record} />}
      {inline ? null : origin?.panel === 'report' ? (
        <Link to={'/today/report' + origin.search}>返回成长报告</Link>
      ) : origin?.panel === 'rhythm' ? (
        <Link to={'/rest/rhythm' + origin.search}>返回作息规律</Link>
      ) : origin?.panel === 'trends' ? (
        <Link to={'/today/trends' + origin.search}>返回健康趋势</Link>
      ) : (
        <Back />
      )}
    </RestScene>
  )
}
