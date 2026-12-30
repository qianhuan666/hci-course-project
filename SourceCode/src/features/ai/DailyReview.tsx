import { CareInsights } from './CareInsights'
import { MemoryForm } from './AgentControls'
import { activeMemories, type Memory } from '../../domain/agent'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp, useNow } from '../../app/state'
import { dayKey } from '../../domain/time'
import { reviewDay, paceText } from '../../domain/dayPlanner'
import { reactions, type Reaction } from '../../domain/agent'
import { observations } from '../../domain/guidance'
import { labels, placeNames } from '../../ui/common'
import { CampusHeader } from '../../ui/Campus'
import { useAgent } from './AgentState'
import campus from '../../ui/Campus.module.css'
import css from './Daily.module.css'

function duration(sec: number) {
  return Math.floor(sec / 60) + ' 分钟' + (sec % 60 ? ' ' + (sec % 60) + ' 秒' : '')
}
export function DailyReview() {
  const { state, send } = useApp()
  const now = useNow()
  const date = dayKey(now)
  const after = state.activities.flatMap((a) => {
    if (a.status !== 'confirmed' || dayKey(a.endedAt ?? a.createdAt) !== date) return []
    const rows = state.checkIns.filter((c) => c.activityId === a.id && c.answer)
    const result = rows.find((c) => c.phase === 'after')
    return result ? [{ a, result, before: rows.find((c) => c.phase === 'before') }] : []
  })
  const feeling = state.checkIns.find((c) => c.phase === 'daily' && dayKey(c.recordedAt) === date)
  const { plan, rows, matched, timer, extra } = reviewDay(state, now)
  const { profile, patch } = useAgent()
  const current = profile.reaction?.date === date ? profile.reaction.value : undefined
  const [chosen, choose] = useState<Reaction>()
  const reaction = chosen ?? current
  return (
    <div className={campus.page}>
      <CampusHeader title="每日复盘" now={now} />
      <div className={css.bar}>
        <Link to="/today">返回首页</Link>
        <Link to="/agent/day">每日规划</Link>
        <Link to="/today/report?from=review">健康成长报告</Link>
        <Link to="/health">健康中心</Link>
      </div>
      <div className={css.layout}>
        <section className={css.box}>
          <section className={css.block} aria-label="今日恢复感受">
            <h2>今天感觉怎么样？</h2>
            <small>和「今天」共用同一条自评，可随时修改或跳过。</small>
            <div className={css.bar}>
              {['状态不错', '身体疲惫', '情绪低落', '不确定'].map((answer) => (
                <button
                  className={answer === feeling?.answer ? undefined : 'secondary'}
                  key={answer}
                  aria-pressed={answer === feeling?.answer}
                  onClick={() => send({ type: 'checkIn', phase: 'daily', answer })}
                >
                  {answer}
                </button>
              ))}
            </div>
            {feeling && (
              <div className={css.bar}>
                今日自评 · {feeling.answer}
                <button
                  className="secondary"
                  onClick={() => send({ type: 'checkIn', phase: 'daily', answer: null })}
                >
                  清除自评
                </button>
              </div>
            )}
            {after.map(({ a, result, before }) => (
              <p key={a.id}>
                {before?.answer && <span>开始前 · {before.answer} → </span>}
                {labels[a.kind]}后 · {result.answer}
              </p>
            ))}
            {!after.length && <small>活动后留下的感受会显示在这里。</small>}
          </section>
          <CareInsights />
          <h2>今日时间对照</h2>
          <small>{date} · 按本机记录统计，勾选不会增加时长。</small>
          {rows.map((r) => (
            <article key={r.label} className={css.block}>
              <div className={css.bar}>
                <b>
                  {r.label} · {r.actual ? duration(r.actual) : '暂无时长'}
                </b>
                <small>{r.planned ? '计划 ' + r.planned + ' 分钟' : '未安排'}</small>
              </div>
              {r.planned > 0 && (
                <>
                  <progress
                    aria-label={r.label + '时长对照'}
                    value={Math.min(r.actual, r.planned * 60)}
                    max={r.planned * 60}
                  />
                  <small>
                    {r.actual === r.planned * 60
                      ? '与计划相同'
                      : (r.actual > r.planned * 60 ? '比计划多 ' : '比计划少 ') +
                        duration(Math.abs(r.actual - r.planned * 60))}
                  </small>
                </>
              )}
            </article>
          ))}
          <small>
            学习计时 {duration(timer)}，另有阅读补记 {duration(extra)}
            。运动与休息取已确认活动，休息不含夜间睡眠。
          </small>
          <Link to="/today/trends">核对原始记录 →</Link>
        </section>
        <div className={css.column}>
          <section className={css.box}>
            <h2>任务核对</h2>
            {plan ? (
              <>
                <p>
                  已勾选 {plan.done.length} / {plan.steps.length} 项 ·{' '}
                  {plan.times
                    ? '按同类记录在计划时段内的重合时间统计，不自动标记完成。'
                    : '尚未排期，无法按时段匹配。'}
                </p>
                {plan.steps.map((a, i) => (
                  <div className={css.block} key={i}>
                    <b>
                      {plan.times?.[i]} {a.title} · 计划 {a.minutes} 分钟
                    </b>
                    <small>
                      {plan.done.includes(i) ? '手动勾选' : '未勾选'} ·{' '}
                      {matched[i] ? '时段内记录 ' + duration(matched[i]!) : '无匹配时长'}
                    </small>
                  </div>
                ))}
              </>
            ) : (
              <p>今天还没有计划，已有记录照常统计。</p>
            )}
          </section>
          <section className={css.box}>
            <h2>今天安排得怎么样？</h2>
            <div className={css.choices}>
              {reactions.map((v) => (
                <button key={v} aria-pressed={reaction === v} onClick={() => choose(v)}>
                  {v}
                </button>
              ))}
            </div>
            {reaction && (
              <>
                <p>下次规划建议 · {paceText[reaction]}</p>
                <button
                  disabled={current === reaction}
                  onClick={() => patch({ reaction: { date, value: reaction } })}
                >
                  {current === reaction ? '已记录本次反馈' : '只记录本次反馈'}
                </button>
                {profile.pace?.value !== reaction && (
                  <button
                    className="secondary"
                    disabled={!profile.memoryOn}
                    onClick={() =>
                      patch({
                        reaction: { date, value: reaction },
                        previousPace: profile.pace,
                        pace: { date, value: reaction },
                      })
                    }
                  >
                    确认用于后续规划
                  </button>
                )}
              </>
            )}
            {!profile.memoryOn && <small>记忆已暂停，不使用长期反馈。</small>}
            {profile.pace && (
              <div className={css.block}>
                <small>
                  {profile.pace.date} 已确认「{profile.pace.value}」
                </small>
                <p>{paceText[profile.pace.value]}</p>
                {profile.previousPace && (
                  <button
                    className="secondary"
                    onClick={() => patch({ pace: profile.previousPace, previousPace: undefined })}
                  >
                    恢复原偏好「{profile.previousPace.value}」
                  </button>
                )}
                <button
                  className="secondary"
                  onClick={() => patch({ pace: undefined, previousPace: undefined })}
                >
                  恢复默认节奏
                </button>
              </div>
            )}
            <Link to="/agent/portrait">杉团眼中的我 →</Link>
          </section>
        </div>
      </div>
    </div>
  )
}
function counts(values: string[]) {
  const entries = new Map<string, number>()
  values.forEach((k) => entries.set(k, (entries.get(k) ?? 0) + 1))
  return [...entries]
    .sort((a, b) => b[1] - a[1])
    .map(([label, n]) => label + ' ' + n + ' 次')
    .join(' · ')
}
export function Portrait() {
  const { state } = useApp()
  const now = useNow()
  const { profile } = useAgent()
  const [topic, setTopic] = useState<Memory['topic']>()
  const v = observations(state, now)
  const notes = activeMemories(profile, v.end)
  const { before, recent } = v
  const cards = [
    [
      '学习时段',
      v.days >= 3
        ? v.days + ' 个学习日中，' + v.late + ' 天曾在 19:00 后开始学习。'
        : '学习日不足 3 天，暂不概括。',
      '按学习任务开始日期去重，不推断效率。',
      '/study/usage?day=' + v.end,
    ],
    [
      '运动偏好',
      v.moves.length >= 3 ? counts(v.moves.map((a) => labels[a.kind])) : '已确认运动不足 3 次。',
      '按结束日期统计已确认运动。频次不代表喜好。',
      '/today/trends',
    ],
    [
      '作息变化',
      before.min !== undefined && recent.min !== undefined
        ? '前 7 天平均 ' +
          duration(before.min * 60) +
          '，近 7 天平均 ' +
          duration(recent.min * 60) +
          '。'
        : '两周各需至少 3 天睡眠记录。',
      '按起床日期统计。前半段记录 ' +
        before.n +
        ' 天，后半段记录 ' +
        recent.n +
        ' 天，缺失日不补零。',
      '/rest/rhythm',
    ],
    [
      '常用场景',
      v.scenes.length >= 3
        ? counts(v.scenes.map((a) => placeNames[a.place!]))
        : '有场景的活动不足 3 次。',
      '仅统计已确认活动中主动选择的场景，不使用定位。',
      '/today/trends',
    ],
    [
      '当前目标',
      v.targets.join(' · ') || '暂未设置目标。',
      '来自当前的运动、作息目标及已确认、未过期的阶段记忆。',
      '/health',
    ],
  ] as const
  return (
    <div className={campus.page}>
      <CampusHeader title="杉团眼中的我" now={now} />
      <div className={css.bar}>
        <Link to="/health">返回健康中心</Link>
        <Link to="/agent/memory">修改个人记忆</Link>
      </div>
      <p>
        近 14 天 · {v.start} 至 {v.end}。仅在本机汇总，修改原始记录后自动更新。
      </p>
      <div className={css.grid}>
        {cards.map(([name, summary, why, to]) => (
          <section className={css.box} key={name}>
            <h2>{name}</h2>
            <b>{summary}</b>
            <details>
              <summary>查看依据</summary>
              <p>{why}</p>
            </details>
            {notes
              .filter((m) => m.topic === name)
              .map((m) => (
                <p key={m.id}>本人说明 · {m.text}</p>
              ))}
            {topic === name && profile.memoryOn ? (
              <>
                <small>说明将存入本机记忆库，不会覆盖原始记录。</small>
                <MemoryForm topic={name} finish={() => setTopic(undefined)} />
              </>
            ) : profile.memoryOn ? (
              <button className="secondary" onClick={() => setTopic(name)}>
                补充{name}说明
              </button>
            ) : (
              <small>记忆已暂停，仍可核对原始数据。</small>
            )}
            <Link to={to}>纠正{name}记录 →</Link>
          </section>
        ))}
      </div>
    </div>
  )
}
