import { useApp } from '../../app/state'
import { courses, movements } from '../../domain/campusCourses'
import { Choices } from './OptionsPanel'
import css from './Grove.module.css'
import type { Module } from '../../domain/campusSession'
import { dailySummary } from '../../domain/selectors'
import { Link } from 'react-router-dom'

export function CheckIn({
  type,
  answer,
  change,
  before = false,
}: {
  type: Module
  answer?: string
  change: (s: string) => void
  before?: boolean
}) {
  const choices =
    type === 'stretch'
      ? ['1', '2', '3', '4', '5', '不适']
      : type === 'breathe'
        ? ['放松些了', '没变化', '仍然紧张', '不确定']
        : ['舒服些了', '没变化', '有些累', '不适']
  const label =
    type === 'stretch' ? (before ? '练习前' : '练习后') + '紧绷感 · 1 轻，5 重' : '现在感觉怎么样？'
  return (
    <div>
      <small>{label}（选填）</small>
      <Choices
        label={label}
        value={answer ?? ''}
        items={choices.map((t) => [t, t])}
        change={(s) => change(s === answer ? '' : s)}
      />
      {answer === '不适' && <p role="alert">请停止练习，先休息一下。如有需要，请寻求专业帮助。</p>}
    </div>
  )
}
export function CourseAdvice({
  pick,
  hide,
  selected,
}: {
  selected: string
  pick: (id: string) => void
  hide: () => void
}) {
  const { state, services, place, minutes } = useApp()
  const now = services.clock.now()
  const recent = state.activities.find(
    (a) => a.campusSession?.module === 'stretch' && a.status === 'confirmed',
  )?.campusSession
  const tired = dailySummary(state, now).feedback?.answer
  if (minutes === 0 || recent?.after === '不适' || tired === '眼睛累' || tired === '身体疲惫')
    return (
      <p>
        杉团建议先离开屏幕，休息一下。<Link to="/rest">去休息</Link>
      </p>
    )
  const good =
    recent?.after && recent.before && Number(recent.after) < Number(recent.before)
      ? courses.find((c) => c.id === recent.courseId)
      : undefined
  const id =
    minutes !== undefined && minutes < 3
      ? 'quick'
      : place === 'library'
        ? 'desk'
        : good && good.min <= (minutes ?? 5)
          ? good.id
          : minutes !== undefined && minutes < 5
            ? 'desk'
            : 'daily'
  const chosen = courses.find((c) => c.id === id)!
  return (
    <details>
      <summary>杉团帮我选课</summary>
      <div className={css.advice}>
        <p>
          {chosen.name} · {chosen.min} 分钟
        </p>
        <small>
          {id === 'quick'
            ? '时间不多，先活动一分钟。'
            : place === 'library'
              ? '图书馆里可以坐着静静跟练。'
              : good?.id === id
                ? '上次你反馈紧绷感有所减轻。'
                : '按可用时间，选一组舒展。'}
        </small>
        <div className={css.choices}>
          {id === selected ? (
            <small>已选择这套课程</small>
          ) : (
            <button className="secondary" onClick={() => pick(id)}>
              选这套
            </button>
          )}
          <button className="secondary" onClick={hide}>
            这次不用
          </button>
        </div>
      </div>
    </details>
  )
}
export function SkipList({
  excluded,
  update,
}: {
  excluded: number[]
  update: (ids: number[]) => void
}) {
  return (
    <details>
      <summary>替换不想做的动作 · {excluded.length} 项</summary>
      <small>取消勾选即可恢复。仅替换为轻量动作或自然放松，保存练习后记住本次选择。</small>
      <div className={css.choices}>
        {movements.slice(1, 17).map(([name], i) => (
          <button
            key={name}
            className="secondary"
            aria-pressed={excluded.includes(i + 1)}
            onClick={() =>
              update(
                excluded.includes(i + 1)
                  ? excluded.filter((x) => x !== i + 1)
                  : [...excluded, i + 1],
              )
            }
          >
            {name}
          </button>
        ))}
      </div>
    </details>
  )
}
