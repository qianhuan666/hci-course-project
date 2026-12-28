import { activityLimit } from '../../domain/selectors/conflicts'
import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, Pause, Play, Square, MoonStar, Plus, Sunrise } from 'lucide-react'
import { Link, useNavigate, useLocation, useParams } from 'react-router-dom'
import { useApp, useNow } from '../../app/state'
import type { Activity } from '../../domain/model'
import { currentStudy, currentActivity } from '../../domain/selectors'
import { elapsed, timeOf, timerText } from '../../domain/time'
import { enableChime, restRemaining, useRestReturn } from '../../ui/Session'
import { AvatarSlot, Missing } from '../../ui/common'
import { LakeView } from '../../ui/RestScene'
import { Fullscreen } from '../../ui/Fullscreen'
import { SoundEntry } from './SoundPlayer'
import css from './Retreat.module.css'

export function NapPage() {
  const { id } = useParams()
  const { state } = useApp()
  const now = useNow()
  const activity = currentActivity(state)
  const [returned, setReturned] = useRestReturn(activity)
  if (!activity || activity.kind !== 'nap' || activity.id !== id) return <Missing to="/rest" />
  return (
    <Nap
      key={id}
      activity={activity}
      now={now}
      returned={returned}
      clearReturn={() => setReturned(false)}
    />
  )
}
type NapProps = { activity: Activity; now: number; returned: boolean; clearReturn: () => void }
function Nap({ activity, now, returned, clearReturn }: NapProps) {
  const { send, state } = useApp()
  const [review, setReview] = useState(!!activity.deadline && activity.status === 'paused')
  const [focus, setFocus] = useState(true)
  const [dim, setDim] = useState(false)
  const room = useRef<HTMLElement>(null)
  const seconds = elapsed(activity.runningSpans, now)
  const planned = activity.plannedSec ?? 0
  const remaining = restRemaining(activity, now)
  const done = remaining <= 0
  const running = activity.status === 'active'
  const recover = returned && done
  const study = currentStudy(state)
  const activityId = activity.id
  useEffect(() => {
    const el = room.current
    if (!el || !focus || !running || done || review) return
    let timer: number
    const show = () => {
      setDim(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setDim(true), 6500)
    }
    const events = ['pointerdown', 'pointermove', 'focusin', 'keydown']
    events.forEach((event) => el.addEventListener(event, show))
    show()
    return () => {
      window.clearTimeout(timer)
      events.forEach((event) => el.removeEventListener(event, show))
    }
  }, [focus, running, done, review])
  function finish() {
    if (running) send({ type: 'pauseActivity', activityId })
    setReview(true)
    clearReturn()
    window.scrollTo(0, 0)
  }
  if (review)
    return (
      <NapResult
        activity={activity}
        seconds={seconds}
        back={() => {
          if (activity.deadline) send({ type: 'resumeActivity', activityId })
          setReview(false)
        }}
      />
    )
  return (
    <section
      className={css.room}
      data-focus={focus || undefined}
      data-napping="true"
      data-dim={dim && focus && running && !done}
      ref={room}
    >
      <LakeView period="night" />
      <div className={css.bar}>
        <button
          onClick={() => {
            setFocus(!focus)
            window.scrollTo(0, 0)
          }}
        >
          <ArrowLeft size={16} />
          {focus ? '退出沉浸' : '进入沉浸'}
        </button>
        <span>
          <MoonStar size={18} /> 月牙湖
        </span>
        {focus ? <Fullscreen /> : <Link to="/today">返回今天</Link>}
      </div>
      <div className={css.main}>
        <div className={css.reading}>
          <h1 role="status">{done ? '时间到了，慢慢起身' : running ? '午休中' : '已暂停'}</h1>
          <strong role="timer">{timerText(Math.max(0, remaining))}</strong>
          <div>
            {!done && running
              ? activity.deadline
                ? '最晚起身 ' + timeOf(activity.deadline)
                : '预计 ' + timeOf(now + remaining * 1000) + ' 结束'
              : '已计时 ' + timerText(seconds)}
          </div>
          <progress
            max={planned || 1}
            value={Math.min(planned, Math.max(0, planned - remaining))}
            aria-label="午休进度"
          />
        </div>
        <div className={css.sleeper} data-done={done}>
          <AvatarSlot pose={done ? 'idle' : 'sleepPrep'} />
        </div>
      </div>
      {recover ? (
        <div className={css.recover}>
          <p role="status">午休已到点，实际休息了多久？</p>
          <button onClick={finish}>核对实际时长</button>
          <button
            onClick={() => {
              clearReturn()
              if (activity.chime) enableChime()
            }}
          >
            查看计时选项
          </button>
        </div>
      ) : (
        <>
          <div className={css.dock}>
            <SoundEntry compact />
            {!activity.deadline && !done && (
              <button
                onClick={() =>
                  send({ type: running ? 'pauseActivity' : 'resumeActivity', activityId })
                }
              >
                {running ? <Pause /> : <Play />}
                {running ? '暂停' : '继续'}
              </button>
            )}
            <button onClick={finish}>
              <Square />
              结束休息
            </button>
          </div>
          {!activity.deadline && Math.max(planned, seconds) <= 175 * 60 && (
            <button
              className={css.more}
              onClick={() => {
                clearReturn()
                send({ type: 'extendNap', activityId })
              }}
            >
              <Plus size={17} />
              再休息 5 分钟
            </button>
          )}
        </>
      )}
      {!focus && study?.note && <p>进度便签 · {study.note}</p>}
    </section>
  )
}

function NapResult({
  activity,
  seconds,
  back,
}: {
  activity: Activity
  seconds: number
  back: () => void
}) {
  const { state, send, confirmSession } = useApp()
  const navigate = useNavigate()
  const study = currentStudy(state)
  const to = study ? '/study/' + study.id : '/today'
  const [feeling, setFeeling] = useState<string>()
  const [error, setError] = useState(false)
  const planned = activity.plannedSec ?? 0
  const [value, setValue] = useState(seconds > planned + 60 ? '' : String(Math.min(seconds, 86400)))
  const limit = activityLimit(state, activity)
  const actual = Number(value)
  const valid = value !== '' && Number.isInteger(actual) && actual >= 0 && actual <= limit
  const activityId = activity.id
  return (
    <section data-focus className={css.result}>
      <LakeView period="dawn" />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          if (
            !confirmSession(
              {
                type: 'confirmActivity',
                activityId,
                seconds: actual,
                count: null,
                corrected: actual !== seconds,
                source: 'timer',
              },
              feeling,
            )
          ) {
            setError(true)
            return
          }
          navigate(to, {
            replace: true,
            state: { feedbackId: feeling ? undefined : activityId, restNotice: 'wake' },
          })
        }}
      >
        <div className={css.wake}>
          <div>
            <small>核对午休记录</small>
            <h1>休息好了吗？</h1>
          </div>
          <AvatarSlot pose="idle" />
        </div>
        <strong>{valid ? timerText(actual) : '请核对时长'}</strong>
        <small>
          计划午休 {timerText(planned)} · 已计时 {timerText(seconds)}
        </small>
        <label>
          实际时长（秒）
          <input
            type="number"
            name="seconds"
            required
            min="0"
            max={limit}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {actual > limit && <p role="alert">请核对实际时长，最多可记 {limit} 秒。</p>}
        {seconds > planned + 60 && <p>计时超过原计划，请按实际休息时长填写。</p>}
        <span>现在感觉如何？（选填）</span>
        <div className={css.options}>
          {['精神多了', '一般', '还困'].map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={feeling === f}
              onClick={() => setFeeling(feeling === f ? undefined : f)}
            >
              {f}
            </button>
          ))}
        </div>
        {study && <small>保存后返回学习任务「{study.title}」</small>}
        {error && <p role="alert">记录尚未保存，输入已保留。请检查本机存储后重试。</p>}
        <button disabled={!valid}>保存记录</button>
        <div className={css.options}>
          <button type="button" onClick={back}>
            返回计时
          </button>
          <button
            type="button"
            onClick={() => {
              send({ type: 'discardActivity', activityId })
              navigate(to, { replace: true })
            }}
          >
            放弃记录
          </button>
        </div>
      </form>
    </section>
  )
}

export function RestNotice() {
  const location = useLocation()
  const [message, setMessage] = useState<string>()
  const initial = useRef(location.key)
  useEffect(() => {
    if (initial.current === location.key || !location.state?.restNotice) {
      setMessage(undefined)
      return
    }
    setMessage(location.state.restNotice)
    const timer = window.setTimeout(() => setMessage(undefined), 2600)
    return () => window.clearTimeout(timer)
  }, [location])
  if (!message) return null
  const sleep = message === 'sleep'
  return (
    <div role="status" className={css.notice} data-sleep={sleep}>
      {sleep ? (
        <>
          <LakeView period="night" />
          <AvatarSlot decorative pose="sleepPrep" />
          <b>晚安，明天见</b>
        </>
      ) : (
        <>
          <Sunrise />
          午休已保存，慢慢起身吧
        </>
      )}
    </div>
  )
}
