import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Workout } from './Workout'
import styles from './Move.module.css'
import { useApp, useNow } from '../../app/state'
import { currentActivity, currentStudy, isMove } from '../../domain/selectors'
import { elapsed, timeOf, timerText } from '../../domain/time'
import { Page, Missing, labels } from '../../ui/common'
import { RestScene } from '../../ui/RestScene'
import restStyles from '../../ui/RestScene.module.css'
import { restRemaining, enableChime } from '../../ui/Session'
import { BreakTimer } from '../../ui/BreakTimer'
export { Move } from './Move'

export function ActivityPage({ mode }: { mode: 'move' | 'nap' | 'break' }) {
  const { id } = useParams()
  const { state, send, restoredId, services } = useApp()
  const origin = useLocation().state
  const navigate = useNavigate()
  const now = useNow()
  const activity = currentActivity(state)
  const study = currentStudy(state)
  const [settle, setSettle] = useState(() =>
    Boolean(activity?.deadline && activity.status === 'paused'),
  )
  const [returned, setReturned] = useState(
    () =>
      (restoredId === id || origin?.startedId !== id) &&
      (mode === 'break' || (mode === 'nap' && !!activity && restRemaining(activity, now) <= 0)),
  )
  useEffect(() => {
    if (mode === 'move' || !activity) return
    const check = () => {
      if (!document.hidden)
        setReturned(mode === 'break' || restRemaining(activity, services.clock.now()) <= 0)
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) check()
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', restore)
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', restore)
    }
  }, [mode, activity, services])
  if (activity?.kind === 'reach') return <Navigate replace to="/move/reach" />
  if (!activity || activity.id !== id || (isMove(activity) ? 'move' : activity.kind) !== mode)
    return <Missing to={mode === 'nap' ? '/rest' : '/today'} />
  const nap = mode === 'nap'
  if (mode === 'move') return <Workout key={activity.id} activity={activity} now={now} />
  const seconds = elapsed(activity.runningSpans, now)
  const remaining = restRemaining(activity, now)
  const breakDone = mode === 'break' && remaining <= 0
  const active = activity.status === 'active'
  const back = study ? '/study/' + study.id : '/today'
  const buttons = nap ? restStyles.buttons : 'row'
  const reviewNow = () => {
    if (active) send({ type: 'pauseActivity', activityId: activity.id })
    setSettle(true)
    setReturned(false)
  }
  const recover = returned && !settle && (!nap || remaining <= 0) && (
    <div role="status">
      <p>
        {nap ? '午休已到点，实际休息了多久？' : '刚才的短休完成了吗？'}{' '}
        离开页面的时间可能包含其他活动，请核对后保存。
      </p>
      <div className={buttons}>
        <button onClick={reviewNow}>核对实际时长</button>
        <button
          className="secondary"
          onClick={() => {
            setReturned(false)
            if (activity.chime) enableChime()
          }}
        >
          {remaining <= 0 ? '查看计时选项' : '返回倒计时'}
        </button>
      </div>
    </div>
  )
  const controls = !settle && !recover && (
    <div className={buttons}>
      {breakDone
        ? (activity.plannedSec ?? 0) <= 86400 - 60 && (
            <button
              className="secondary"
              onClick={() => {
                setReturned(false)
                send({ type: 'extendBreak', activityId: id })
              }}
            >
              再休息 1 分钟
            </button>
          )
        : !activity.deadline && (
            <button
              className={'secondary'}
              onClick={() =>
                send({ type: active ? 'pauseActivity' : 'resumeActivity', activityId: id })
              }
            >
              {active ? '暂停' : '继续'}
            </button>
          )}
      <button onClick={reviewNow}>结束休息</button>
    </div>
  )
  const review = settle && (
    <form
      className={nap ? restStyles.card : 'panel'}
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const actual = Number(data.get('seconds'))
        send({
          type: 'confirmActivity',
          activityId: id,
          seconds: actual,
          count: null,
          corrected: actual !== seconds,
          source: 'timer',
        })
        navigate(back, { replace: true, state: { feedbackId: id } })
      }}
    >
      <h2>{nap ? '核对午休记录' : '核对记录'}</h2>
      {nap && <p>计划午休 {timerText(activity.plannedSec ?? 0)}，请按实际休息时长修改。</p>}
      <div>
        <label>
          实际时长（秒）
          <input
            type="number"
            name="seconds"
            min="0"
            max="86400"
            required
            defaultValue={
              nap && seconds > (activity.plannedSec ?? 0) + 60 ? '' : Math.min(seconds, 86400)
            }
          />
        </label>
      </div>
      <div className={buttons}>
        <button>保存记录</button>
        <button
          className="secondary"
          type="button"
          onClick={() => {
            if (activity.deadline && activity.status === 'paused')
              send({ type: 'resumeActivity', activityId: activity.id })
            setSettle(false)
          }}
        >
          返回计时
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            send({ type: 'discardActivity', activityId: id })
            navigate(back, { replace: true })
          }}
        >
          放弃记录
        </button>
      </div>
    </form>
  )
  const links = (
    <>
      {study?.note && <p className={styles.note}>进度便签 · {study.note}</p>}
      <Link to="/today">返回今天</Link>
    </>
  )
  if (nap) {
    const done = remaining <= 0
    const planned = activity.plannedSec ?? 0
    const heading = settle
      ? '本次已计时'
      : done
        ? '时间到了，慢慢起身'
        : active
          ? '午休中'
          : '已暂停'
    return (
      <RestScene
        napping={!settle}
        now={now}
        title="午休"
        heading={heading}
        seconds={settle ? seconds : Math.max(0, remaining)}
      >
        {review || (
          <section className={restStyles.dark}>
            {recover}
            <div className={restStyles.line}>
              <strong>已计时 {timerText(seconds)}</strong>
              {active && !done && (
                <span>
                  {activity.deadline
                    ? '最晚起身 ' + timeOf(activity.deadline)
                    : '预计 ' + timeOf(now + remaining * 1000) + ' 结束'}
                </span>
              )}
            </div>
            <progress max={planned || 1} value={Math.min(planned, seconds)} aria-label="午休进度" />
            {controls}
            {!activity.deadline && Math.max(planned, seconds) <= 175 * 60 && (
              <button
                className={restStyles.extend}
                onClick={() => {
                  setReturned(false)
                  send({ type: 'extendNap', activityId: id })
                }}
              >
                再休息 5 分钟
              </button>
            )}
          </section>
        )}
        {links}
      </RestScene>
    )
  }
  return (
    <Page title={labels[activity.kind]}>
      <BreakTimer
        far={activity.name === '远眺'}
        title={breakDone ? '计时已结束' : '剩余时间'}
        seconds={Math.max(remaining, 0)}
      >
        <p>
          计划 {Number(activity.plannedSec) / 60} 分钟 ·{' '}
          {breakDone ? '已到点' : active ? '计时中' : '已暂停'}
        </p>
        {recover}
        {controls}
      </BreakTimer>
      {review}
      {links}
    </Page>
  )
}
