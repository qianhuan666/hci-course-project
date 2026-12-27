import type { ReactNode } from 'react'
import { Flag, Waves } from 'lucide-react'
import { CampusHeader } from '../../ui/Campus'
import { AvatarSlot } from '../../ui/common'
import { timerText } from '../../domain/time'
import type { Activity } from '../../domain/model'
import campus from '../../ui/Campus.module.css'
import styles from './Move.module.css'

import { useApp } from '../../app/state'
import { dailySummary } from '../../domain/selectors'
import { goalsAt, weeklyMovement } from '../../domain/selectors/progress'
import prep from './Prepare.module.css'

export function WeekValue({ now, extra }: { now: number; extra?: number }) {
  const { state } = useApp()
  const goals = goalsAt(state, now)
  const goal = goals?.current
  if (!goal) return <>未设置</>
  if (goals.paused) return <>已暂停</>
  const { seconds, count } = weeklyMovement(state, now)
  const value =
    goal.unit === 'minutes' ? (seconds + (extra ?? 0)) / 60 : count + Number(extra !== undefined)
  return <>{Math.min(100, Math.floor((value * 100) / goal.target))}%</>
}

export function Lake({
  now,
  children,
  heading,
  summary,
  editGoal,
}: {
  now: number
  children: ReactNode
  heading: string
  summary: boolean
  editGoal?: () => void
}) {
  const { state } = useApp()
  const goal = goalsAt(state, now)
  const { count, seconds } = weeklyMovement(state, now)
  const progress = goal?.current.unit === 'minutes' ? seconds / 60 : count
  const { movement, moveSec } = dailySummary(state, now)
  const unknown = movement.length && !movement.some((a) => a.actualSec !== null)
  return (
    <div className={campus.page + ' ' + prep.lobby}>
      <CampusHeader now={now} title="运动" />
      <section className={prep.hero} aria-label="紫霞湖与三迎桥">
        <span>
          <Waves size={17} />
          南理工 · 紫霞湖与三迎桥
        </span>
        <h2>{heading}</h2>
        {summary && (
          <div className={prep.stats}>
            <div>
              今日运动
              <strong>
                {unknown
                  ? '待补'
                  : moveSec < 60 && moveSec > 0
                    ? moveSec
                    : Math.floor(moveSec / 60)}
                {!unknown && <small>{moveSec < 60 && moveSec > 0 ? '秒' : '分钟'}</small>}
              </strong>
            </div>
            <div>
              运动次数
              <strong>
                {movement.length}
                <small>次</small>
              </strong>
            </div>
            <button
              type="button"
              className={prep.goal}
              aria-label={goal ? undefined : '设置本周目标'}
              onClick={() => {
                if (!goal) editGoal?.()
                document.getElementById('weekly-goal')?.scrollIntoView({ block: 'center' })
              }}
            >
              {goal && !goal.paused && progress >= goal.current.target ? '本周已达成' : '本周目标'}
              {!goal ? (
                <strong>设置目标 ›</strong>
              ) : (
                <>
                  <b>
                    {goal.paused
                      ? '已暂停'
                      : Math.floor(progress) +
                        ' / ' +
                        goal.current.target +
                        (goal.current.unit === 'minutes' ? ' 分钟' : ' 次')}
                  </b>
                  <progress
                    aria-label="本周完成比例"
                    max={goal.current.target}
                    value={Math.min(goal.current.target, progress)}
                  />
                </>
              )}
            </button>
          </div>
        )}
        <div className={prep.buddy}>
          <AvatarSlot pose="move" />
        </div>
      </section>
      {children}
    </div>
  )
}
export function MoveProgress({
  activity,
  seconds,
  review = false,
}: {
  activity: Activity
  seconds: number
  review?: boolean
}) {
  const goal = activity.plannedSec
  const turn = activity.route?.turnSec
  if (!goal) return <p>已计时 {timerText(seconds)}</p>
  return (
    <div className={styles.progress}>
      <div className={styles.line}>
        <b>
          <Flag size={18} />
          {turn === undefined ? '计划' : '原计划'} {goal / 60} 分钟
        </b>
        <span role={seconds >= goal && !review ? 'status' : undefined}>
          {review
            ? '计时 ' + timerText(seconds)
            : turn !== undefined
              ? '折返后已走 ' + timerText(seconds - turn)
              : seconds >= goal
                ? '已达计划，可继续运动'
                : '还剩 ' + timerText(goal - seconds)}
        </span>
      </div>
      <progress aria-label="运动进度" max={goal} value={Math.min(seconds, goal)} />
    </div>
  )
}
