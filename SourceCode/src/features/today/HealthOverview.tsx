import { useState } from 'react'
import { ChevronDown, ChevronRight, HeartPulse } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useApp } from '../../app/state'
import { healthFacts, type Day } from '../../domain/selectors/health'
import { timeOf, timerText } from '../../domain/time'
import { morningText } from '../../ui/Morning'
import styles from './HealthOverview.module.css'

export function HealthOverview({
  summary,
  now,
  showBreaks,
}: {
  summary: Day
  now: number
  showBreaks: () => void
}) {
  const [open, toggle] = useState(false)
  const { state, send } = useApp()
  const facts = open ? healthFacts(state, summary, now) : undefined
  const rows = facts
    ? ([
        [
          '学习节奏',
          facts.continuous !== undefined
            ? '本段 ' + facts.continuous + ' 分钟'
            : facts.learning === undefined
              ? '未记录'
              : '今日 ' + timerText(facts.learning),
          '/study/usage',
        ],
        ['身体活动', facts.movement, '/move'],
        [
          '睡眠作息',
          facts.sleep ?? (summary.sleep.length ? '已记录 · 未设目标' : '未记录'),
          '/rest/rhythm',
        ],
        [
          '心情与精力',
          [
            summary.feedback?.answer,
            summary.morning?.energy ? morningText(summary.morning).split(' · ').at(-1) : undefined,
          ]
            .filter(Boolean)
            .join(' · ') || '未自评',
          '#',
        ],
        [
          '休息情况',
          (summary.breakKnown ? '已确认 ' + summary.breakCount + ' 次间歇' : '未记录') +
            (summary.unverified.length ? ' · ' + summary.unverified.length + ' 段待核实' : ''),
          '',
        ],
      ] as const)
    : []
  const energy = summary.morning?.energy
  return (
    <div className={styles.wrap}>
      <div className={styles.line}>
        <button
          className={styles.toggle}
          onClick={() => {
            const target = document.querySelector<HTMLDetailsElement>('#morning-check')
            if (target) {
              target.open = true
              target.querySelector('summary')?.focus()
              target.scrollIntoView({ block: 'center' })
            }
          }}
        >
          晨间精力 <b>{energy ? energy + ' / 5' : '未记录'}</b>
        </button>
        <button
          className={styles.toggle}
          aria-label={summary.feedback ? '修改今日感受' : '说说感受'}
          aria-describedby="current-feeling"
          onClick={() => {
            const target = document.getElementById('daily-feeling')
            target?.querySelector('button')?.focus()
            target?.scrollIntoView({ block: 'center' })
          }}
        >
          <span id="current-feeling">
            {summary.feedback
              ? timeOf(summary.feedback.recordedAt) + ' · ' + summary.feedback.answer
              : '说说感受'}
          </span>
          <ChevronRight size={14} />
        </button>
      </div>
      <button className={styles.toggle} aria-expanded={open} onClick={() => toggle(!open)}>
        <HeartPulse size={17} />
        健康概览
        <ChevronDown size={16} />
      </button>
      {open && (
        <section className={styles.rows} aria-label="健康概览">
          {summary.morning?.energyAt && (
            <small>晨间精力 · 本人填写于 {timeOf(summary.morning.energyAt)}</small>
          )}
          {rows.map(([label, value, path]) => {
            const child = (
              <>
                <strong>{label}</strong>
                <span>{value}</span>
                <ChevronRight size={15} />
              </>
            )
            return path && path !== '#' ? (
              <Link key={label} to={path}>
                {child}
              </Link>
            ) : (
              <button
                key={label}
                onClick={() => {
                  if (path) {
                    document.getElementById('daily-feeling')?.scrollIntoView({ block: 'center' })
                  } else {
                    toggle(false)
                    showBreaks()
                  }
                }}
              >
                {child}
              </button>
            )
          })}
          <label>
            <input
              type="checkbox"
              checked={state.preferences.showHomeAdvice}
              onChange={(e) =>
                send({ type: 'preferences', patch: { showHomeAdvice: e.target.checked } })
              }
            />
            在首页显示活动推荐
          </label>
          <small>
            杉团在本机结合场景、天气和今日感受给出建议。晨间精力需另行选择，随时可关闭。
          </small>
        </section>
      )}
    </div>
  )
}
