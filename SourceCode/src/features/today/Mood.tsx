import { HealthBack } from './HealthBack'
import { useState, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Heart, ChevronLeft, ChevronRight, LockKeyhole } from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { dayKey, campusTime, timeOf } from '../../domain/time'
import { dayMs, startOfWeek } from '../../domain/selectors/progress'
import { moods, moodWeek, examActive, type DiaryEntry } from '../../domain/wellbeing'
import { CampusHeader } from '../../ui/Campus'
import { ConfirmButton } from '../../ui/common'
import { useAssistant } from '../ai/Assistant'
import campus from '../../ui/Campus.module.css'
import css from './Growth.module.css'
import m from './Mood.module.css'
const colors = ['#ffe09a', '#caead8', '#bfe5f7', '#e2d9f6', '#f9caba', '#d0dbeb', '#f3c1cd']
function Journal({
  date,
  entry,
  markDirty,
}: {
  date: string
  entry?: DiaryEntry
  markDirty: (value: boolean) => void
}) {
  const { state, send } = useApp()
  const [mood, setMood] = useState(entry?.mood)
  const [source, setSource] = useState(entry?.source ?? '')
  const [note, setNote] = useState(entry?.note ?? '')
  const [visible, show] = useState(!!entry?.visible)
  const [saved, setSaved] = useState(false)
  const feeling = state.checkIns.find((c) => c.phase === 'daily' && dayKey(c.recordedAt) === date)
  const stress = state.stress.filter((r) => dayKey(r.createdAt) === date)
  const changed =
    entry?.mood !== mood ||
    (entry?.source ?? '') !== source ||
    (entry?.note ?? '') !== note ||
    !!entry?.visible !== visible
  useEffect(() => markDirty(changed), [markDirty, changed])
  return (
    <section className={css.card} aria-label="心情日记">
      <h2>心情日记 · {date.slice(5)}</h2>
      {feeling?.answer && <small>当天自评 · {feeling.answer}</small>}
      <div className={m.tags}>
        {moods.map((label, i) => (
          <button key={label} aria-pressed={label === mood} onClick={() => setMood(label)}>
            <i style={{ background: colors[i] }} />
            {label}
          </button>
        ))}
      </div>
      <label>
        压力来源（选填）
        <input
          maxLength={40}
          placeholder="例如，期末复习"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />
      </label>
      <label>
        写给自己（选填）
        <textarea
          rows={4}
          maxLength={500}
          value={note}
          placeholder="今天有什么值得记下的小事？"
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <label className={m.check}>
        <input type="checkbox" checked={visible} onChange={(e) => show(e.target.checked)} />
        仅在当天首页展示心情标签
      </label>
      <small>
        <LockKeyhole size={14} />{' '}
        日记与来源仅保存在这台设备，不附加到模型请求。共用设备上的其他人可能看到记录。
      </small>
      <div className="row">
        <button
          disabled={!mood || !changed}
          onClick={() => {
            if (mood) {
              send({ type: 'diary', date, entry: { date, mood, note, source, visible } })
              setSaved(true)
            }
          }}
        >
          保存日记
        </button>
        {entry && (
          <ConfirmButton
            label="删除日记"
            message="删除所选日期的日记及心情标签？当天自评与学习压力记录会保留。"
            confirm={() => {
              send({ type: 'diary', date })
              setMood(undefined)
              setSource('')
              setNote('')
              show(false)
              setSaved(false)
            }}
          />
        )}
      </div>
      {saved && !changed && <small role="status">已保存到本机</small>}
      {stress.map((r) => (
        <article className={m.stress} key={r.id}>
          <b>{timeOf(r.createdAt)} · 学习压力</b>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const reason = String(new FormData(e.currentTarget).get('reason'))
              send({ type: 'editStress', id: r.id, reason })
            }}
          >
            <input
              aria-label="学习压力来源"
              required
              pattern=".*[^ ]+.*"
              maxLength={60}
              name="reason"
              defaultValue={r.reason}
            />
            <div className="row">
              <button className="secondary">保存来源</button>
              <ConfirmButton
                label="删除压力记录"
                message="仅删除这次学习压力记录。"
                confirm={() => send({ type: 'deleteStress', id: r.id })}
              />
            </div>
          </form>
          <label className={m.check}>
            <input
              type="checkbox"
              checked={r.shared}
              onChange={(e) => send({ type: 'shareStress', id: r.id, shared: e.target.checked })}
            />
            仅在当天首页展示压力状态
          </label>
        </article>
      ))}
    </section>
  )
}
export default function Mood() {
  const { state, send } = useApp()
  const { open } = useAssistant()
  const now = useNow(),
    today = dayKey(now)
  const fromAgent = useLocation().state?.fromAgent
  const [date, setDate] = useState(today)
  const [dirty, markDirty] = useState(false)
  function select(day: string) {
    if (day !== date && (!dirty || window.confirm('当前日记还未保存，放弃这次修改并切换日期？')))
      setDate(day)
  }
  const month = date.slice(0, 7)
  const first = campusTime(month + '-01T00:00')
  const next = campusTime(dayKey(first + 32 * dayMs).slice(0, 7) + '-01T00:00')
  const start = startOfWeek(campusTime(date + 'T00:00'))
  const weekly = moodWeek(state, start)
  const previous = moodWeek(state, start - 7 * dayMs)
  const current = state.diary?.find((d) => d.date === date)
  const exam = examActive(state, now)
  const marked = new Set([
    ...state.stress.map((r) => dayKey(r.createdAt)),
    ...state.checkIns.filter((r) => r.phase === 'daily').map((r) => dayKey(r.recordedAt)),
  ])
  const entries = new Map(state.diary?.map((d) => [d.date, d]))
  return (
    <div className={campus.page}>
      <CampusHeader title="情绪日历" now={now} />
      {fromAgent ? (
        <Link
          to="/agent"
          onClick={(e) => {
            if (dirty && !window.confirm('日记还未保存，放弃修改并返回吗？')) e.preventDefault()
          }}
        >
          返回 AI 杉团
        </Link>
      ) : (
        <HealthBack />
      )}
      <div className={m.layout}>
        <div className={css.stack}>
          <section className={css.hero} aria-label="月历">
            <div className={m.month}>
              <button
                className="secondary"
                aria-label="上一月"
                onClick={() => select(dayKey(first - dayMs))}
              >
                <ChevronLeft />
              </button>
              <strong>{month.replace('-', ' 年 ')} 月</strong>
              <button
                className="secondary"
                aria-label="下一月"
                disabled={next > now}
                onClick={() => select(dayKey(next))}
              >
                <ChevronRight />
              </button>
            </div>
            <div className={m.days}>
              {Array.from('一二三四五六日', (v) => (
                <small key={v}>{v}</small>
              ))}
              {Array.from({ length: Math.round((next - first) / dayMs) }, (_, i) => {
                const key = dayKey(first + i * dayMs),
                  entry = entries.get(key)
                return (
                  <button
                    key={key}
                    aria-pressed={date === key}
                    aria-label={
                      key + ' ' + (entry?.mood ?? (marked.has(key) ? '有自评或压力记录' : '未记录'))
                    }
                    style={{
                      gridColumnStart:
                        i === 0 ? 1 + Math.round((first - startOfWeek(first)) / dayMs) : undefined,
                    }}
                    disabled={key > today}
                    onClick={() => select(key)}
                  >
                    {i + 1}
                    {entry ? (
                      <i style={{ background: colors[moods.indexOf(entry.mood)] }} />
                    ) : marked.has(key) ? (
                      <i />
                    ) : null}
                  </button>
                )
              })}
            </div>
            <div className={m.legend}>
              <small>彩点代表心情，灰点代表已有自评或学习压力记录。</small>
              {date !== today && (
                <button className="secondary" onClick={() => select(today)}>
                  今天
                </button>
              )}
            </div>
          </section>
          <section className={css.card}>
            <h2>这一周的心情</h2>
            <small>
              {dayKey(start)} 至 {dayKey(start + 6 * dayMs)}
            </small>
            <p>
              记录 {weekly.entries.length} 天，上周 {previous.entries.length} 天。
            </p>
            <div className={m.week} aria-label="每日心情">
              {Array.from({ length: 7 }, (_, i) => {
                const key = dayKey(start + i * dayMs),
                  mood = entries.get(key)?.mood
                return (
                  <button
                    key={key}
                    disabled={key > today}
                    aria-pressed={date === key}
                    aria-label={'查看本周' + '一二三四五六日'[i] + '的日记，' + (mood ?? '未记录')}
                    onClick={() => select(key)}
                  >
                    <small>{key.slice(8)}</small>
                    <span>{mood ?? '—'}</span>
                  </button>
                )
              })}
            </div>
            <small>按日记日期展示，空白日不推测心情。</small>
            {weekly.entries.length > 0 && (
              <p>{weekly.moods.map((v) => v.label + ' ' + v.count + ' 天').join(' · ')}</p>
            )}
            {previous.entries.length > 0 && (
              <small>
                上周 · {previous.moods.map((v) => v.label + ' ' + v.count + ' 天').join(' · ')}
              </small>
            )}
            {weekly.sources.length > 0 && (
              <details>
                <summary>查看本周压力来源</summary>
                {weekly.sources.map((v) => (
                  <p key={v.label}>
                    {v.label} · {v.count} 次
                  </p>
                ))}
              </details>
            )}
          </section>
        </div>
        <div className={css.stack}>
          <Journal markDirty={markDirty} key={date} date={date} entry={current} />
          <section className={css.card}>
            <h2>
              <Heart size={18} /> 给自己一点空间
            </h2>
            <div className="row">
              <button onClick={() => open({ mode: 'listen' })}>听我说说</button>
              <Link to="/rest/breathe" state={{ fromMood: true }}>
                呼吸放松
              </Link>
            </div>
            <label className={m.check}>
              <input
                type="checkbox"
                checked={exam}
                onChange={(e) =>
                  send({
                    type: 'preferences',
                    patch: { examUntil: e.target.checked ? dayKey(now + 6 * dayMs) : undefined },
                  })
                }
              />
              考试周关怀 · 7 天
            </label>
            <small>
              {exam ? '至 ' + state.preferences.examUntil + '，随时可关。' : '从今天起生效。'}
              开启学习页的自适应提醒后，可选首次 25 分钟提醒。不会自动修改你的计划。
            </small>
            <Link to="/study">去学习页设置</Link>
          </section>
        </div>
      </div>
    </div>
  )
}
