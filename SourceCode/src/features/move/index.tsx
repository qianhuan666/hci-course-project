import { activityLimit } from '../../domain/selectors/conflicts'
import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Workout } from './Workout'
import styles from './Move.module.css'
import { useApp, useNow } from '../../app/state'
import { currentActivity, currentStudy, isMove } from '../../domain/selectors'
import { elapsed } from '../../domain/time'
import { Page, Missing, labels } from '../../ui/common'
import { restRemaining, enableChime, useRestReturn } from '../../ui/Session'
import { BreakTimer } from '../../ui/BreakTimer'
export { Move } from './Move'

export function ActivityPage({ mode }: { mode: 'move' | 'break' }) {
  const { id } = useParams()
  const { state, send } = useApp()
  const navigate = useNavigate()
  const now = useNow()
  const activity = currentActivity(state)
  const study = currentStudy(state)
  const [settle, setSettle] = useState(false)
  const [returned, setReturned] = useRestReturn(activity)
  if (activity?.campus) return <Navigate replace to="/move/studio" />
  if (activity?.kind === 'reach') return <Navigate replace to="/move/reach" />
  if (!activity || activity.id !== id || (isMove(activity) ? 'move' : activity.kind) !== mode)
    return <Missing to="/today" />
  if (mode === 'move') return <Workout key={activity.id} activity={activity} now={now} />
  const limit = activityLimit(state, activity)
  const seconds = elapsed(activity.runningSpans, now)
  const remaining = restRemaining(activity, now)
  const breakDone = mode === 'break' && remaining <= 0
  const active = activity.status === 'active'
  const back = study ? '/study/' + study.id : '/today'
  const reviewNow = () => {
    if (active) send({ type: 'pauseActivity', activityId: activity.id })
    setSettle(true)
    setReturned(false)
  }
  const recover = returned && !settle && (
    <div role="status">
      <p>刚才的短休完成了吗？ 离开页面的时间可能包含其他活动，请核对后保存。</p>
      <div className="row">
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
    <div className="row">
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
      className="panel"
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
      <h2>核对记录</h2>
      <div>
        <label>
          实际时长（秒）
          <input
            type="number"
            name="seconds"
            min="0"
            max={limit}
            required
            defaultValue={Math.min(seconds, 86400)}
          />
        </label>
        {limit < 86400 && <small>关联学习间歇最多可记 {limit} 秒，请核对实际时长。</small>}
      </div>
      <div className="row">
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
