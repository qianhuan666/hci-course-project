import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sprout, Leaf, ChevronRight, X } from 'lucide-react'
import { useApp } from '../../app/state'
import { lessons } from '../../domain/studio'
import { dayKey } from '../../domain/time'
import { DAY } from '../../domain/timetable'
import { practiceDates } from '../../domain/selectors/coachGrowth'
import { moveAdvice } from '../../domain/selectors/moveAdvice'
import { useMoveSession } from './MoveSession'
import css from './MoveCompanion.module.css'

export function Suggestion({ now, games }: { now: number; games: boolean }) {
  const { state, place, minutes, campusWeather } = useApp()
  const session = useMoveSession()
  const [dismissed, dismiss] = useState(session.current.dismissed)
  if (dismissed) return null
  const tip = moveAdvice(state, now, place, minutes, campusWeather.current, games)
  if (!tip) return null
  const name = lessons[tip.routine][0]
  return (
    <section aria-label="杉团今日推荐" className={css.suggestion}>
      <div className={css.bar}>
        <h2>
          <Sprout size={20} />
          杉团推荐
        </h2>
        <button
          aria-label="本次不再推荐"
          title="本次不再推荐"
          onClick={() => {
            session.current.dismissed = true
            dismiss(true)
          }}
        >
          <X size={17} />
        </button>
      </div>
      <div className={css.text}>
        <b>{name}</b>
        <small>{tip.reason}</small>
      </div>
      <div className={css.links}>
        {tip.offerRest && <Link to="/rest">去休息</Link>}
        <Link to={'/move/studio?routine=' + tip.routine} aria-label="查看推荐项目">
          查看
          <ChevronRight size={16} />
        </Link>
      </div>
    </section>
  )
}

export function GrowthLink({ now }: { now: number }) {
  const { state } = useApp()
  const dates = useMemo(() => practiceDates(state.activities), [state.activities])
  const days = Array.from({ length: 7 }, (_, i) => dayKey(now - (6 - i) * DAY))
  const recent = days.filter((d) => dates.has(d)).length
  return (
    <Link
      to="/today/report?from=move"
      className={css.growth}
      aria-label="杉团成长记，查看健康成长报告"
    >
      <div className={css.bar}>
        <h2>
          <Leaf size={19} />
          杉团成长记
        </h2>
        <ChevronRight size={18} />
      </div>
      <span>{dates.size ? '累计陪练 ' + dates.size + ' 天' : '完成一次陪练，点亮今天的叶子'}</span>
      <div className={css.week} aria-hidden="true">
        {days.map((d, i) => (
          <div key={d} data-lit={dates.has(d)}>
            <Leaf size={17} />
            {i === 6 ? '今' : Number(d.slice(-2))}
          </div>
        ))}
      </div>
      <small>近 7 天练习 {recent} 天 · 休息不会清零</small>
    </Link>
  )
}
