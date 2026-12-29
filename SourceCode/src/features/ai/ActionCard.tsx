import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp, useNow } from '../../app/state'
import { currentActivity, currentStudy, activePath } from '../../domain/selectors'
import { timeOf, dayKey } from '../../domain/time'
import { actionSchema, actionLabels, type HealthAction } from '../../domain/wellbeing'
import { available, emptyTable } from '../../domain/timetable'
import { useLaunch } from '../../ui/useLaunch'
import css from './Care.module.css'
export function Fields({
  action: a,
  change,
}: {
  action: HealthAction
  change: (a: HealthAction) => void
}) {
  return (
    <>
      <div className={css.pair}>
        <label>
          项目
          <select
            value={a.kind}
            onChange={(e) => {
              const kind = e.target.value as HealthAction['kind']
              change({ ...a, kind, title: actionLabels[kind] })
            }}
          >
            {Object.entries(actionLabels).map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          时长（分钟）
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={180}
            value={a.minutes || ''}
            onChange={(e) => change({ ...a, minutes: Number(e.target.value) })}
          />
        </label>
      </div>
      <label>
        任务名称
        <input
          maxLength={60}
          value={a.title}
          onChange={(e) => change({ ...a, title: e.target.value })}
        />
      </label>
    </>
  )
}
export function ActionCard({
  action,
  cancel,
  close,
  changeDraft,
}: {
  action: HealthAction
  changeDraft?: (a: HealthAction) => void
  cancel: () => void
  close: () => void
}) {
  const { state, send } = useApp()
  const [own, changeOwn] = useState(action)
  const draft = changeDraft ? action : own
  const change = changeDraft ?? changeOwn
  const now = useNow()
  const navigate = useNavigate()
  const launch = useLaunch()
  const started = useRef(false)
  const study = currentStudy(state)
  const busy = currentActivity(state) || (draft.kind === 'study' && study)
  const valid = actionSchema.safeParse(draft)
  const end = now + draft.minutes * 60000
  const gap = available(state.timetable ?? emptyTable(dayKey(now)), now)
  const conflicts = gap.leave !== undefined && end > gap.leave
  const suggest = state.agent?.permission === 'suggest'
  function confirm() {
    if (!valid.success || busy || started.current || suggest) return
    started.current = true
    const { kind, title, minutes } = valid.data
    if (kind === 'study') {
      const id = send({
        type: 'startStudy',
        title,
        intervalSec: minutes * 60,
        seated: false,
        firstOnly: true,
      })
      navigate('/study/s-' + id)
    } else launch(kind, minutes, undefined, { name: title })
    close()
  }
  return (
    <div className={css.pane}>
      <header>
        <h2>核对计时任务</h2>
        <p>在本机执行，确认前不会开始或写入记录。</p>
      </header>
      <section className={css.card}>
        <Fields action={draft} change={change} />
        {valid.success ? (
          <>
            <b>
              现在 {timeOf(now)} 开始 · {dayKey(now) !== dayKey(end) ? '明天 ' : ''}
              {timeOf(end)} {draft.kind === 'study' ? '首次提醒' : '计划结束'}
            </b>
            <small>
              {draft.kind === 'study'
                ? '计时不会自动结束。只调整首次休息提醒，保留默认间隔。'
                : study
                  ? '将关联当前学习任务，学习计时暂停，活动后可继续。'
                  : '只启动计时，实际时长由你结束后核对。'}
            </small>
            {(state.windDowns[0]?.quietUntil ?? 0) > now && (
              <small>夜间静音中，提示可能静音。</small>
            )}
          </>
        ) : (
          <p className={css.error}>请填写任务名和 1 至 180 分钟的整数时长。</p>
        )}
        {conflicts && (
          <p role="alert">与「{gap.next?.course.title}」上课或出发时间冲突，请先核对时长。</p>
        )}
        {suggest && <p>仅建议模式下请到功能页手动开始。</p>}
        {busy && <p role="alert">已有未结束的计时，请先处理当前任务。</p>}
        <div className={css.actions}>
          {busy ? (
            <button
              onClick={() => {
                navigate(activePath(state) ?? '/today')
                close()
              }}
            >
              查看当前任务
            </button>
          ) : (
            <button disabled={!valid.success || suggest} onClick={confirm}>
              确认开始
            </button>
          )}
          <button className={css.light} onClick={cancel}>
            取消
          </button>
        </div>
      </section>
    </div>
  )
}
