import { dayKey } from '../domain/time'
import { Sunrise, MoonStar, Sun, Check, ChevronDown } from 'lucide-react'
import { useApp } from '../app/state'
import type { Morning } from '../domain/model'
import styles from './Morning.module.css'

const fields = {
  quality: {
    name: '睡眠质量',
    question: '昨晚睡得怎样？',
    icon: MoonStar,
    levels: ['很差', '较差', '一般', '较好', '很好'],
  },
  energy: {
    name: '晨间精力',
    question: '醒来时精神如何？',
    icon: Sun,
    levels: ['很困', '犯困', '尚可', '清醒', '充沛'],
  },
} as const
export function morningText(entry?: Morning) {
  return (['quality', 'energy'] as const)
    .map((key) => {
      const score = entry?.[key]
      return fields[key].name + ' ' + (score ? fields[key].levels[score - 1] : '未填')
    })
    .join(' · ')
}
export function MorningCard({ date, compact = false }: { date: string; compact?: boolean }) {
  const { state, send, services } = useApp()
  const entry = state.mornings.find((r) => r.date === date)
  const content = (
    <div className={styles.body}>
      <p>按醒来日保存，可只答一项。选中即保存。</p>
      <div className={styles.groups}>
        {(['quality', 'energy'] as const).map((field) => {
          const { icon: Icon, name, levels, question } = fields[field]
          const score = entry?.[field]
          function save(value: number | null) {
            send({ type: 'morning', field, date, score: value })
          }
          return (
            <div
              role="group"
              aria-label={name}
              key={field}
              className={styles.group}
              data-field={field}
            >
              <div className={styles.heading}>
                <Icon size={17} aria-hidden="true" />
                {question}
                {score && (
                  <button
                    type="button"
                    className={styles.clear}
                    aria-label={'清除' + name}
                    onClick={() => save(null)}
                  >
                    清除
                  </button>
                )}
              </div>
              <div className={styles.options}>
                {levels.map((label, i) => (
                  <button
                    type="button"
                    key={label}
                    aria-pressed={score === i + 1}
                    onClick={() => save(i + 1)}
                  >
                    <span aria-hidden="true">{score === i + 1 ? <Check size={15} /> : i + 1}</span>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      {entry?.energy &&
        date === dayKey(services.clock.now()) &&
        (state.preferences.showHomeAdvice || state.agent?.care) && (
          <label className="row">
            <input
              type="checkbox"
              checked={state.preferences.morningAdviceDate === date}
              onChange={(e) =>
                send({
                  type: 'preferences',
                  patch: { morningAdviceDate: e.target.checked ? date : undefined },
                })
              }
            />
            允许杉团用晨间精力调整今天的建议
          </label>
        )}
    </div>
  )
  if (compact)
    return (
      <details id="morning-check" className={styles.fold}>
        <summary>
          <Sunrise size={18} />
          <span>晨间自评{entry && <small>{morningText(entry)}</small>}</span>
          <ChevronDown size={15} />
        </summary>
        {content}
      </details>
    )
  return (
    <section aria-label="晨间自评" className={styles.card}>
      <h2>
        <Sunrise size={21} aria-hidden="true" />
        晨间自评<small>{date} 醒来</small>
      </h2>
      {content}
    </section>
  )
}
