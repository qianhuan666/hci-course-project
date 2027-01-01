import { CampusBreak } from '../campus/CampusBreak'
import { studyOffer } from '../../domain/selectors/health'
import { useAssistant } from '../ai/Assistant'
import { ReminderSwitch } from '../../app/AndroidReminders'
import { Focus, StudySheet } from './Focus'
import focus from './Focus.module.css'
import { studyLight, WindowScene } from './WindowScene'
import library from './Library.module.css'
import { usageDay } from '../../domain/selectors/usage'
import { StudyTools, StressHistory } from './StudyTools'
import { timeConflict, conflictMessage } from '../../domain/selectors/conflicts'
import { ConflictLink } from '../../ui/ConflictLink'
import { Fatigue } from './Fatigue'
import { FatigueHistory } from '../../ui/Feedback'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  Sparkles,
  Armchair,
  ScanFace,
  Bell,
  BellOff,
  BookOpen,
  ChartNoAxesColumn,
  PersonStanding,
  ArrowUpRight,
  Check,
  Clock3,
  Coffee,
  Footprints,
  Moon,
  Maximize2,
  Pause,
  PencilLine,
  Play,
  Undo2,
} from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import {
  currentActivity,
  currentReminder,
  currentStudy,
  dailySummary,
  prefersQuiet,
  selectAvatarView,
  studySeconds,
} from '../../domain/selectors'
import { dayKey, elapsed, timeOf, timerText } from '../../domain/time'
import type { StudyCommand } from '../../domain/commands'
import type { StudyBreak, StudySession as Session } from '../../domain/model'
import { RestSound } from '../../ui/Session'
import { labels, Missing, Ongoing, ConfirmButton } from '../../ui/common'
import { CampusHeader, Companion } from '../../ui/Campus'
import { useLaunch } from '../../ui/useLaunch'
import { BeforeFeeling, FeedbackPrompt, SwitchNote } from '../../ui/Feedback'
import campus from '../../ui/Campus.module.css'
import styles from './Study.module.css'

const Posture = lazy(() => import('./Posture'))

function PostureEntry({
  open,
  toggle,
  focused,
}: {
  open: boolean
  toggle: (open: boolean) => void
  focused: boolean
}) {
  if (open)
    return (
      <div className={focused ? focus.camera : undefined}>
        <Suspense fallback={<p role="status">正在打开坐姿提示…</p>}>
          <Posture close={() => toggle(false)} />
        </Suspense>
      </div>
    )
  if (focused) return null
  return (
    <button className={styles.posture} onClick={() => toggle(true)} aria-label="坐姿提示">
      <ScanFace size={20} />
      坐姿提示 <small>可选 · 开启前先了解相机用途</small>
    </button>
  )
}

function StudySummary({ now }: { now: number }) {
  const { state } = useApp()
  const day = usageDay(state, dayKey(now), now)
  const { breakCount } = dailySummary(state, now)
  const sessions = state.studies.filter((study) =>
    study.runningSpans.some((span) => span.start < now && (span.end ?? now) > day.midnight),
  )
  const minutes = Math.floor(day.learning / 60)
  return (
    <div className={library.stats} role="group" aria-label="今日学习概览">
      <div>
        今日学习
        <strong>
          {day.learning > 0 && !minutes ? '不足 1' : minutes}
          <small>分钟</small>
        </strong>
      </div>
      <div>
        学习次数
        <strong>
          {sessions.length}
          <small>次</small>
        </strong>
      </div>
      <div>
        学习间歇
        <strong>
          {breakCount}
          <small>次</small>
        </strong>
      </div>
    </div>
  )
}

function Desk({
  now,
  children,
  session,
  focused,
}: {
  focused?: boolean
  now: number
  children: ReactNode
  session?: Session
}) {
  const { place, state } = useApp()
  const running = state.runtime.activeRef?.kind === 'study'
  const quiet = prefersQuiet(state, place, now)
  const light = studyLight(now)
  return (
    <div
      className={focused ? campus.page : campus.page + ' ' + library.page}
      data-library={focused ? undefined : light}
      data-focus={focused || undefined}
    >
      {!focused && (
        <div className={focus.backdrop} data-light={light}>
          <WindowScene />
        </div>
      )}
      {!focused && <CampusHeader title="学习" now={now} />}
      {!focused && (
        <section className={library.hero} data-session={!!session} aria-label="图书馆窗景">
          <div className={library.intro}>
            <span>
              <BookOpen size={16} />
              {session
                ? running
                  ? '本次学习'
                  : '已暂停'
                : place === 'library'
                  ? '南理工 · 图书馆'
                  : '南理工 · 图书馆窗景'}
              {quiet && ' · 安静'}
            </span>
            {session ? (
              <>
                <strong role="timer">{timerText(studySeconds(state, session, now))}</strong>
                <h2 title={session.title}>{session.title}</h2>
              </>
            ) : (
              <h2>开始一段学习</h2>
            )}
          </div>
          {!session && <StudySummary now={now} />}
          <div className={library.scene}>
            <span className={library.books} />
            <Companion pose="study" />
            <span className={library.plant} />
          </div>
        </section>
      )}
      {children}
    </div>
  )
}

export function Study() {
  const { state } = useApp()
  const { id } = useParams()
  const now = useNow()
  const study = currentStudy(state)
  const [posture, setPosture] = useState(false)
  const [mode, setMode] = useState<'desk' | 'focus'>()
  const running = state.runtime.activeRef?.kind === 'study'
  const focused = !!study && !!id && (mode ? mode === 'focus' : running)
  function switchMode(active: boolean) {
    setMode(active ? 'focus' : 'desk')
    window.scrollTo(0, 0)
  }
  if (id && (!study || study.id !== id)) return <Missing to="/study" />
  if (currentActivity(state))
    return (
      <Desk now={now}>
        <Ongoing />
      </Desk>
    )
  return (
    <Desk now={now} session={study} focused={focused}>
      {(study ? running : posture) && (
        <PostureEntry open={posture} toggle={setPosture} focused={focused} />
      )}
      {!study ? (
        <StudyStart now={now} posture={posture} togglePosture={() => setPosture(!posture)} />
      ) : id ? (
        <StudySession
          study={study}
          now={now}
          focused={focused}
          switchMode={switchMode}
          posture={posture}
          togglePosture={setPosture}
        />
      ) : (
        <Navigate replace to={'/study/' + study.id} />
      )}
    </Desk>
  )
}

function StudyStart({
  now,
  posture,
  togglePosture,
}: {
  now: number
  posture: boolean
  togglePosture: () => void
}) {
  const { state, send } = useApp()
  const navigate = useNavigate()
  const { open } = useAssistant()
  const [task, setTask] = useState('')
  const recent = [
    ...new Set(
      state.studies.filter((s) => s.endedAt && s.title && s.title !== '自习').map((s) => s.title),
    ),
  ].slice(0, 3)
  const [minutes, setMinutes] = useState(String(state.preferences.intervalSec / 60))
  const [custom, setCustom] = useState(![25, 45, 50].includes(Number(minutes)))
  const offer = studyOffer(state, now)
  const [applyFirst, setApplyFirst] = useState(false)
  const keep = state.preferences.keepStudyIntervalDate === dayKey(now)
  const once = applyFirst && !!offer && !keep
  function keepInterval(value: boolean) {
    setApplyFirst(false)
    if (offer && keep !== value)
      send({
        type: 'preferences',
        patch: { keepStudyIntervalDate: value ? dayKey(now) : undefined },
      })
  }
  const interval = once ? offer.minutes : Number(minutes)
  const valid = Number.isInteger(interval) && interval >= 1 && interval <= 180
  const due = now + interval * 60000
  const quietUntil = state.windDowns[0]?.quietUntil ?? 0
  return (
    <>
      <div className={library.preparation}>
        <form
          className={library.setup}
          onSubmit={(event) => {
            event.preventDefault()
            if (!valid) return
            const data = new FormData(event.currentTarget)
            const id = send({
              type: 'startStudy',
              title: String(data.get('title')),
              intervalSec: interval * 60,
              firstOnly: once,
              seated: data.has('seated'),
            })
            navigate('/study/s-' + id)
          }}
        >
          <div className={library.fields}>
            <div className={library.task}>
              <div className={library.taskHeader}>
                <label htmlFor="study-task">
                  <span>
                    <PencilLine size={18} />
                    学习任务 <small>选填</small>
                  </span>
                </label>
                <button
                  type="button"
                  aria-label="请杉团帮我规划学习"
                  onClick={() => open({ mode: 'plan', scene: 'study', task })}
                >
                  <Sparkles size={15} />
                  智能规划
                </button>
              </div>
              <input
                aria-label="学习任务"
                name="title"
                id="study-task"
                value={task}
                onChange={(e) => setTask(e.target.value)}
                maxLength={80}
                placeholder="例如，复习数据结构的图论部分"
              />
            </div>
            <div className={library.interval}>
              <div className={library.line}>
                <label htmlFor="interval">
                  <Bell size={18} />
                  休息提醒间隔<small>（分钟）</small>
                </label>
                <small id="next-reminder">
                  {!valid
                    ? '请输入 1–180 分钟'
                    : quietUntil > due
                      ? '夜间静音中'
                      : '预计 ' +
                        (dayKey(now) === dayKey(due) ? '' : '明天 ') +
                        timeOf(due) +
                        ' 提醒'}
                </small>
              </div>
              {offer && (
                <div className={library.offer}>
                  {once || keep ? (
                    <>
                      <span>
                        {once
                          ? '首次按建议提醒，之后恢复 ' + offer.original + ' 分钟。'
                          : '按所选间隔提醒。'}
                      </span>
                      <button type="button" onClick={() => keepInterval(false)}>
                        撤回
                      </button>
                    </>
                  ) : (
                    <>
                      <span>
                        杉团 · {offer.reason ?? '早上你说有点困'}，要调整第一次休息提醒吗？
                      </span>
                      <button type="button" onClick={() => setApplyFirst(true)}>
                        首次 {offer.minutes} 分钟
                      </button>
                      <button type="button" onClick={() => keepInterval(true)}>
                        保持原样
                      </button>
                    </>
                  )}
                </div>
              )}
              <div className={library.presets}>
                {[25, 45, 50].map((n) => (
                  <button
                    type="button"
                    key={n}
                    aria-pressed={(!custom || once) && interval === n}
                    onClick={() => {
                      keepInterval(true)
                      setCustom(false)
                      setMinutes(String(n))
                    }}
                  >
                    {n}
                  </button>
                ))}
                <input
                  id="interval"
                  aria-describedby="next-reminder"
                  name="interval"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="180"
                  placeholder="自定义"
                  required={custom && !once}
                  value={custom && !once ? minutes : ''}
                  onChange={(e) => {
                    keepInterval(true)
                    setCustom(true)
                    setMinutes(e.target.value)
                  }}
                />
              </div>
            </div>
          </div>
          <div className={library.switches} role="group" aria-label="学习与放松">
            <label>
              <Armchair size={19} />
              <span>
                我正坐着<small>久坐计时</small>
              </span>
              <input name="seated" type="checkbox" aria-label="我正坐着" />
            </label>
            <button
              type="button"
              onClick={togglePosture}
              aria-expanded={posture}
              aria-label="坐姿提示"
            >
              <ScanFace size={19} />
              <span>
                坐姿提示<small>{posture ? '收起并关闭' : '相机可选'}</small>
              </span>
              <i aria-hidden="true" />
            </button>
          </div>
          <details className={library.adapt}>
            <summary>自适应提醒 · {state.preferences.adaptiveStudy ? '已开启' : '可选'}</summary>
            <label>
              <input
                type="checkbox"
                checked={!!state.preferences.adaptiveStudy}
                onChange={(e) => {
                  setApplyFirst(false)
                  send({
                    type: 'preferences',
                    patch: { adaptiveStudy: e.target.checked, keepStudyIntervalDate: undefined },
                  })
                }}
              />
              允许根据学习节奏建议首次间隔
            </label>
            <small>
              仅使用今日自评、考试周设置和近七天最近一次学习的疲劳或延后记录。原间隔超过 25
              分钟时可选，采纳只影响第一次提醒。晨间精力单独授权。
            </small>
            <Link to="/today/mood">设置考试周关怀</Link>
          </details>
          <ReminderSwitch type="study" />
          <button disabled={!valid} className={library.start}>
            <Play size={18} fill="currentColor" />
            开始学习
          </button>
        </form>
        <section className={library.tools} aria-label="学习辅助工具">
          <h2>学习工具</h2>
          <Link to="/study/stretch" aria-label="肩颈放松">
            <PersonStanding />
            <span>
              肩颈放松<small>杉境舒展</small>
            </span>
            <ArrowUpRight size={16} />
          </Link>
          <Link to="/study/usage" aria-label="使用回顾">
            <ChartNoAxesColumn />
            <span>
              使用回顾<small>计时与阅读</small>
            </span>
            <ArrowUpRight size={16} />
          </Link>
          {!!recent.length && (
            <div className={library.recent}>
              <strong>最近任务</strong>
              {recent.map((t) => (
                <button key={t} type="button" title={t} onClick={() => setTask(t.slice(0, 80))}>
                  {t}
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
      {state.stress.length > 0 && (
        <div className={styles.surface}>
          <StressHistory />
        </div>
      )}
      <FatigueHistory />
    </>
  )
}

function Backfill({ entry }: { entry: StudyBreak }) {
  const { state, send } = useApp()
  const pending = state.runtime.pendingUndo
  const edited = state.activities.find(
    (a) => a.id === pending?.activityId && a.revision !== pending?.activityRevision,
  )
  const limit = Math.floor(((entry.windowEnd ?? entry.windowStart) - entry.windowStart) / 60000)
  return (
    <form
      className={styles.card}
      onSubmit={(e) => {
        e.preventDefault()
        send({
          type: 'backfillWalk',
          breakId: entry.id,
          seconds: Number(new FormData(e.currentTarget).get('minutes')) * 60,
        })
      }}
    >
      <h2 role="status">
        <Check size={20} />
        已记 1 次间歇{entry.deductSec !== null && ' · 步行 ' + timerText(entry.deductSec)}
      </h2>
      {!edited && limit > 0 && (
        <>
          <label>
            实际步行分钟数
            <input
              name="minutes"
              type="number"
              aria-describedby="walk-window"
              min="0"
              max={limit}
              placeholder={'最多 ' + limit + ' 分钟'}
              required
            />
          </label>
          <small id="walk-window">
            离开时段 {timeOf(entry.windowStart)} – {timeOf(entry.windowEnd ?? entry.windowStart)} ·
            最多补记 {limit} 分钟
          </small>
        </>
      )}
      <div className={styles.actions}>
        {!edited && limit > 0 && <button>补时长</button>}
        {edited ? (
          <ConfirmButton
            label="撤销间歇"
            message={
              '将同时撤销 ' +
              timeOf(entry.windowStart) +
              ' – ' +
              timeOf(entry.windowEnd ?? entry.windowStart) +
              ' 的步行记录' +
              (edited.name ? '「' + edited.name + '」' : '') +
              ' ' +
              timerText(edited.actualSec ?? 0) +
              '、关联感受和 1 次学习间歇，恢复学习计时与原提醒。'
            }
            confirm={() =>
              send({ type: 'undoBreak', breakId: entry.id, confirmedRevision: edited.revision })
            }
          />
        ) : (
          <button
            type="button"
            className="secondary"
            onClick={() => send({ type: 'undoBreak', breakId: entry.id })}
          >
            <Undo2 size={17} />
            撤销间歇
          </button>
        )}
      </div>
    </form>
  )
}

type Choice = Extract<StudyCommand, { type: 'respondReminder' }>['choice']
function Reminder({ open, focused }: { open: () => void; focused: boolean }) {
  const { state, send, place } = useApp()
  const now = useNow()
  const reminder = currentReminder(state)
  const [expanded, setExpanded] = useState(false)
  if (!reminder) return null
  const conflict =
    reminder.hiddenAt !== undefined
      ? timeConflict(
          state,
          reminder.hiddenAt,
          reminder.returnedAt ?? reminder.dueAt,
          Math.max(state.savedAt, now),
        )
      : undefined
  const respond = (choice: Choice) =>
    send({ type: 'respondReminder', reminderId: reminder.id, choice, place })
  if (reminder.state === 'deferred')
    return (
      <div className={styles.folded}>
        <span>书签已夹好</span>
        <button onClick={open}>这题做完了</button>
      </div>
    )
  if (!expanded && reminder.hiddenAt === undefined)
    return (
      <div className={styles.folded}>
        <span>
          <Bell size={15} /> 有空时歇一会
        </span>
        <button onClick={() => setExpanded(true)}>查看选择</button>
      </div>
    )
  const panel = (
    <section className={styles.card} data-bookmark>
      {reminder.hiddenAt !== undefined ? (
        <>
          <h2 role="status">刚才休息过吗？</h2>
          <p>看纸质资料也算学习，离屏时间由你确认。</p>
          <div className={styles.actions}>
            {conflict && (
              <div role="alert">
                {conflictMessage(conflict)}
                <ConflictLink conflict={conflict} />
              </div>
            )}
            <button disabled={!!conflict} onClick={() => respond('walked')}>
              起身走了走
            </button>
            <button
              className="secondary"
              onClick={() => {
                setExpanded(false)
                respond('studying')
              }}
            >
              还在学习
            </button>
            <button className={styles.text} onClick={() => respond('skip')}>
              跳过
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 role="status">到休息时间啦</h2>
          <button className={styles.text} onClick={() => setExpanded(false)}>
            收起提醒
          </button>
          <p>
            {(reminder.postponements ?? 0) >= 2 && state.preferences.showHomeAdvice
              ? '杉团 · 已延后两次，要不要选「做完这题」，等你主动回来？'
              : '抬头看看远处，回来接着做这题。'}
          </p>
          <div className={styles.actions}>
            <button onClick={open}>现在休息</button>
            <button className="secondary" onClick={() => respond('defer')}>
              做完这题
            </button>
            <button className={styles.text} onClick={() => respond('later')}>
              <Clock3 size={16} />5 分钟后
            </button>
            <button className={styles.text} onClick={() => respond('mute')}>
              <BellOff size={16} />
              本次静音
            </button>
          </div>
          <CampusBreak />
        </>
      )}
    </section>
  )
  return focused ? (
    <StudySheet
      label="学习间歇提醒"
      dismiss={reminder.hiddenAt === undefined ? () => setExpanded(false) : undefined}
    >
      {panel}
    </StudySheet>
  ) : (
    panel
  )
}

function Note({
  study,
  choosing,
  onContinue,
  marked,
}: {
  study: Session
  choosing: boolean
  marked: boolean
  onContinue: () => void
}) {
  const { send, place } = useApp()
  const location = useLocation()
  const launch = useLaunch()
  const [before, setBefore] = useState<string>()
  const [minutes, setMinutes] = useState(3)
  const [far, setFar] = useState(false)
  return (
    <section className={styles.card} data-bookmark={marked}>
      {choosing && <h2>想怎么休息？</h2>}
      <label>
        <span className={styles.label}>
          <PencilLine size={18} />
          进度便签
        </span>
        <input
          value={study.note}
          maxLength={200}
          onChange={(e) => send({ type: 'saveNote', studyId: study.id, note: e.target.value })}
          placeholder="回来后从哪里继续？"
        />
      </label>
      <details className={styles.options} open={choosing}>
        <summary>
          短休设置 · {far ? '远眺' : '闭眼短休'} · {minutes} 分钟
        </summary>
        <Link to="/study/wake?minutes=3">校园唤醒 · 限时活动 →</Link>
        <div className={styles.presets} role="group" aria-label="休息方式">
          <button aria-pressed={!far} onClick={() => setFar(false)}>
            闭眼短休
          </button>
          <button aria-pressed={far} onClick={() => setFar(true)}>
            远眺
          </button>
        </div>
        <div className={styles.presets} role="group" aria-label="短休时长">
          {[1, 3, 5].map((n) => (
            <button key={n} aria-pressed={minutes === n} onClick={() => setMinutes(n)}>
              {n} 分钟
            </button>
          ))}
        </div>
        <RestSound />
      </details>
      {!location.state?.feedbackId && <SwitchNote place={place} />}
      <BeforeFeeling value={before} onChange={setBefore} />
      <div className={styles.actions}>
        <button
          className={choosing ? '' : 'secondary'}
          onClick={() => launch('break', minutes, before, { name: far ? '远眺' : '闭眼短休' })}
        >
          <Coffee size={18} />
          {far ? '远眺' : '离屏短休'} {minutes} 分钟
        </button>
        <Link className="button secondary" to="/move" state={{ before }}>
          <Footprints size={18} />
          走一走
        </Link>
      </div>
      <div className={styles.links}>
        <Link to="/move/routes" state={{ before }}>
          <Footprints size={16} />
          校园步行
        </Link>
        <Link to="/wind-down">
          <Moon size={16} />
          明天继续
        </Link>
        {choosing && (
          <button className={styles.text} onClick={onContinue}>
            继续学习
          </button>
        )}
      </div>
    </section>
  )
}

function StudySession({
  study,
  now,
  focused,
  switchMode,
  posture,
  togglePosture,
}: {
  study: Session
  now: number
  focused: boolean
  switchMode: (active: boolean) => void
  posture: boolean
  togglePosture: (open: boolean) => void
}) {
  const id = study.id
  const location = useLocation()
  const { state, send } = useApp()
  const navigate = useNavigate()
  const reminder = currentReminder(state)
  const [openId, setOpenId] = useState<string>()
  const entry = state.breaks.find((b) => b.id === state.runtime.pendingUndo?.breakId)
  const seated = study.seatedSpans.at(-1)
  const running = state.runtime.activeRef?.kind === 'study'
  const view = selectAvatarView(state, now)
  const due = !!reminder && running && !view.muted && view.reminder !== 'none'
  const choosing = due && openId === reminder.id
  const breaks = new Set(state.breaks.filter((b) => b.studyId === study.id).map((b) => b.id))
  const history = state.activities.filter(
    (a) => a.status === 'confirmed' && a.breakId && breaks.has(a.breakId),
  )
  const note = (
    <Note
      key={study.id}
      study={study}
      choosing={choosing}
      marked={choosing || !due || reminder.state === 'deferred'}
      onContinue={() => {
        if (reminder) send({ type: 'respondReminder', reminderId: reminder.id, choice: 'skip' })
      }}
    />
  )
  const status = !running ? (
    <h2>
      <Pause size={18} />
      已暂停
    </h2>
  ) : view.muted ? (
    <h2>
      <BellOff size={18} />
      夜间静音中
    </h2>
  ) : reminder?.state === 'muted' ? (
    <div className={styles.links}>
      <span>本次已静音</span>
      <button
        className={styles.text}
        onClick={() => send({ type: 'restoreReminder', studyId: id })}
      >
        恢复提醒
      </button>
    </div>
  ) : (
    <h2>
      <Bell size={18} />
      {due || !reminder ? '学习计时中' : '下次提醒 ' + timeOf(reminder.dueAt)}
    </h2>
  )
  const seat = (
    <button
      className={styles.text}
      aria-pressed={seated?.end === null}
      onClick={() => {
        if (seated?.end === null) {
          togglePosture(false)
          switchMode(focused)
        }
        send({ type: 'toggleSeat', studyId: id })
      }}
    >
      <Armchair size={18} />
      {seated?.end === null ? (
        <span>
          本段坐着 {timerText(elapsed([seated], now))}
          <br />
          已起身
        </span>
      ) : (
        '我正坐着'
      )}
    </button>
  )

  const actions = (
    <>
      <button
        onClick={() => {
          togglePosture(false)
          switchMode(!running || focused)
          send({ type: running ? 'pauseStudy' : 'resumeStudy', studyId: id })
          if (location.state?.feedbackId) navigate(location.pathname, { replace: true })
        }}
      >
        {running ? (
          <>
            <Pause size={18} />
            暂停学习
          </>
        ) : (
          <>
            <Play size={18} />
            继续学习
          </>
        )}
      </button>
      <ConfirmButton
        label="结束学习"
        message={'确认结束「' + study.title + '」并查看本次学习小结吗？'}
        confirm={() => {
          send({ type: 'endStudy', studyId: id })
          navigate('/today', { state: { completedStudy: id } })
        }}
      />
    </>
  )
  const notice = choosing ? (
    focused ? (
      <StudySheet label="选择短休" dismiss={() => setOpenId(undefined)}>
        {note}
      </StudySheet>
    ) : (
      note
    )
  ) : (
    due && <Reminder focused={focused} key={reminder.id} open={() => setOpenId(reminder.id)} />
  )
  const backfill = entry && <Backfill key={entry.id} entry={entry} />
  if (focused)
    return (
      <Focus
        study={study}
        now={now}
        running={running}
        exit={() => switchMode(false)}
        posture={posture}
        togglePosture={() => togglePosture(!posture)}
        status={due ? notice : status}
        due={due}
        progress={
          reminder && running && !view.muted
            ? Math.max(
                0,
                Math.min(
                  1,
                  1 - (reminder.dueAt - now) / Math.max(1, reminder.dueAt - reminder.createdAt),
                ),
              )
            : undefined
        }
        seat={seat}
        actions={actions}
        backfill={backfill}
      />
    )
  return (
    <>
      <button className="secondary" onClick={() => switchMode(true)}>
        <Maximize2 size={17} />
        进入专注
      </button>
      {notice}
      {backfill}
      <div className={choosing ? undefined : styles.pair}>
        <section className={styles.card}>
          {status}
          {!running && study.note && <p className={styles.resume}>接着做 · {study.note}</p>}
          <div className={styles.actions}>{actions}</div>
          {running && seat}
          {running && <Fatigue studyId={id} />}
        </section>
        {!running && <FeedbackPrompt />}
        {!choosing && note}
      </div>
      <StudyTools session={study} />
      <FatigueHistory studyId={id} />
      {history.length > 0 && (
        <section className={styles.card}>
          <h2>本次学习的间歇</h2>
          {history.map((a) => (
            <Link key={a.id} to={'/records/' + a.id}>
              {timeOf(a.endedAt ?? a.createdAt)} · {labels[a.kind]}
              {a.name && ' · ' + a.name} ·{' '}
              {state.checkIns.find((c) => c.activityId === a.id && c.phase === 'after')?.answer ??
                '查看记录'}
            </Link>
          ))}
        </section>
      )}
    </>
  )
}
