import { Link } from 'react-router-dom'
import { CalendarDays, ArrowRight } from 'lucide-react'
import { useAgent } from './AgentState'
import { useApp, useNow } from '../../app/state'
import { needsShift } from '../../domain/dayPlanner'
import css from './Daily.module.css'
export function PlannerLink() {
  const { state } = useApp()
  const now = useNow()
  const { preview, receipt } = useAgent()
  const applied = receipt && JSON.stringify(state.healthPlan) === JSON.stringify(receipt.plan)
  const late = needsShift(state, now)
  return (
    <Link className={css.entry} to={'/agent/day' + (late ? '?shift=1' : '')}>
      <CalendarDays size={19} />
      <span>
        {preview
          ? '继续核对今日安排'
          : late
            ? '待办已错过或与课表冲突，预览调整'
            : applied
              ? '查看排期结果'
              : '杉团每日规划'}
      </span>
      <ArrowRight size={17} />
    </Link>
  )
}
