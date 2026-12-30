import { ReminderSwitch } from '../../app/AndroidReminders'
import { useLayoutEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  ChartColumn,
  MapPinned,
  Check,
  ChevronRight,
  Clock3,
  History,
  Play,
  ChevronDown,
  Timer,
  Undo2,
} from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import {
  currentActivity,
  currentStudy,
  dailySummary,
  isMove,
  pendingSwitch,
  prefersQuiet,
  walkIssue,
  mergeWalk,
} from '../../domain/selectors'
import { timeConflict } from '../../domain/selectors/conflicts'
import { ConflictLink } from '../../ui/ConflictLink'
import { campusTime, localInput, timeOf, timerText } from '../../domain/time'
import { ConfirmButton, labels, Ongoing } from '../../ui/common'
import { useLaunch } from '../../ui/useLaunch'
import { useMoveSession, phoneSteps, type ExerciseId } from './MoveSession'
import { Suggestion, GrowthLink } from './MoveCompanion'
import { WeeklyGoal } from './WeeklyGoal'
import { Lake } from './Lake'
import { Categories, Catalog, type Category } from './MoveCatalog'
import { SportIcon } from './SportIcon'
import prep from './Prepare.module.css'
import styles from './Move.module.css'
import { BeforeFeeling, SwitchNote } from '../../ui/Feedback'

export type Sport = 'walk' | 'run' | 'ball' | 'other'

type ExerciseKind = 'walk' | 'run' | 'other'
const exercises: { id: ExerciseId; label: string; kind: ExerciseKind; method: string }[] = [
  { id: 'walk', label: '步行', kind: 'walk', method: '手机计步' },
  { id: 'run', label: '跑步', kind: 'run', method: '手机计步' },
  { id: 'squat', label: '深蹲', kind: 'other', method: '视频计数' },
  { id: 'jumping-jack', label: '开合跳', kind: 'other', method: '视频计数' },
]
function exerciseForKind(kind: string | undefined): ExerciseId {
  if (kind === 'run') return 'run'
  if (kind === 'other' || kind === 'ball') return 'squat'
  return 'walk'
}

function Setup({
  onWalk,
  quiet,
  directed,
}: {
  onWalk?: () => void
  quiet: boolean
  directed: boolean
}) {
  const { place, state } = useApp()
  const launch = useLaunch()
  const session = useMoveSession()
  const location = useLocation()
  const [before, setBefore] = useState<string | undefined>(location.state?.before)
  const requestedExercise = new URLSearchParams(location.search).get('exercise')
  const presetExercise: ExerciseId | undefined =
    requestedExercise === 'walk' ||
    requestedExercise === 'run' ||
    requestedExercise === 'squat' ||
    requestedExercise === 'jumping-jack'
      ? requestedExercise
      : undefined
  const next = pendingSwitch(state, place, useNow())
  const suggested = location.state?.place === place ? location.state : undefined
  const saved = directed ? undefined : session.current.setup
  const [picked, setPicked] = useState<ExerciseId | undefined>(saved?.picked ?? presetExercise)
  const [minutes, setMinutes] = useState(saved?.minutes ?? String(suggested?.minutes ?? 5))
  const [custom, setCustom] = useState(saved?.custom ?? ![3, 5, 10].includes(Number(minutes)))
  useLayoutEffect(() => {
    session.current.setup = { picked, minutes, custom }
  }, [session, picked, minutes, custom])
  const exerciseId =
    picked ??
    presetExercise ??
    (suggested
      ? exerciseForKind(suggested.suggestedKind)
      : next && next.kind !== 'break'
        ? exerciseForKind(next.kind)
        : quiet
          ? 'squat'
          : 'walk')
  const exercise = exercises.find((item) => item.id === exerciseId)!
  const kind = exercise.kind
  const indoor = place && place !== 'outdoor'
  const [silent, setSilent] = useState<boolean>()
  const [posture, setPosture] = useState('')
  const [space, setSpace] = useState('')
  const [customName, setName] = useState('')
  const quietOnly = silent ?? quiet
  const quietConflict = quietOnly && (exerciseId === 'run' || exerciseId === 'jumping-jack')
  const neededSpace = kind === 'other' ? '一臂' : '开阔场地'
  const allowed = !quietConflict && posture !== '坐姿' && (!space || space === neededSpace)
  const name =
    kind === 'walk'
      ? '顺路走一段'
      : kind === 'run'
        ? '去操场慢跑'
        : customName.trim() || exercise.label
  const canWalk = posture !== '坐姿' && (!space || space === '开阔场地')
  return (
    <form
      className={prep.setup}
      onSubmit={(e) => {
        e.preventDefault()
        if (allowed)
          launch(kind, Number(minutes), before, {
            suggestionId: suggested?.suggestionId,
            name,
            exercise:
              exerciseId === 'squat' || exerciseId === 'jumping-jack' ? exerciseId : undefined,
          })
      }}
    >
      <div className={prep.sports} role="group" aria-label="运动方式">
        {exercises.map((item) => (
          <button
            key={item.id}
            type="button"
            data-sport={item.id}
            aria-pressed={exerciseId === item.id}
            onClick={() => setPicked(item.id)}
          >
            <SportIcon kind={item.id} />
            <span>
              {item.label}
              <small>{item.kind !== 'other' && !phoneSteps() ? '仅计时' : item.method}</small>
            </span>
            {exerciseId === item.id && (
              <i>
                <Check size={14} strokeWidth={3} />
              </i>
            )}
          </button>
        ))}
      </div>
      <div className={prep.plan}>
        <label htmlFor="minutes">
          <Timer size={18} />
          计划时长（分钟）
        </label>
        <div className={prep.duration}>
          {[3, 5, 10].map((m) => (
            <button
              type="button"
              key={m}
              aria-pressed={!custom && Number(minutes) === m}
              onClick={() => {
                setCustom(false)
                setMinutes(String(m))
              }}
            >
              {m} 分钟
            </button>
          ))}
          <input
            id="minutes"
            aria-label="计划时长（分钟）"
            name="minutes"
            type="number"
            inputMode="numeric"
            min="1"
            max="360"
            placeholder="自定义"
            required={custom}
            value={custom ? minutes : ''}
            onChange={(e) => {
              setCustom(true)
              setMinutes(e.target.value)
            }}
          />
        </div>
      </div>
      <details className={styles.filters + ' ' + prep.more}>
        <summary>
          <span>更多设置</span>
          <small>
            活动条件 · {quietOnly ? '安静' : posture || '姿势不限'} · {space || '空间不限'}
          </small>
          <ChevronDown size={17} />
        </summary>
        {next && !suggested?.override && <SwitchNote place={place} />}
        <div className={styles.fields}>
          <label>
            姿势
            <select
              value={posture}
              onChange={(e) => {
                setPosture(e.target.value)
              }}
            >
              <option value="">不限</option>
              <option>坐姿</option>
              <option>站姿</option>
            </select>
          </label>
          <label>
            可用空间
            <select
              value={space}
              onChange={(e) => {
                setSpace(e.target.value)
              }}
            >
              <option value="">不限</option>
              <option>座位</option>
              <option>一臂</option>
              <option>开阔场地</option>
            </select>
          </label>
        </div>
        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={quietOnly}
            onChange={(e) => {
              setSilent(e.target.checked)
            }}
          />
          只看安静活动
        </label>
        {kind === 'other' && (
          <label>
            自定义名称（选填）
            <input
              value={customName}
              maxLength={60}
              placeholder={exercise.label}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
        {kind !== 'walk' && canWalk && (
          <button
            type="button"
            className="secondary"
            onClick={(e) => {
              if (e.currentTarget.form?.reportValidity())
                launch('walk', Number(minutes), before, {
                  name: '顺路走走',
                  suggestionId: suggested?.suggestionId,
                })
            }}
          >
            顺路走走 · {minutes || '待选'} 分钟
          </button>
        )}
        <BeforeFeeling value={before} onChange={setBefore} />
        <p>
          {kind === 'other'
            ? '记录方式：摄像头识别' + exercise.label + '次数'
            : '记录方式：陀螺仪与加速度计估算步数，不读取定位'}
          。识别可选，也可以只计时。
        </p>
      </details>
      {!allowed && (
        <div role="status" className={styles.idea}>
          <div>
            <b>没有符合条件的活动</b>
            <p>
              {quietConflict
                ? '如需安静，可改选步行或深蹲。'
                : '当前运动需要站姿和' + neededSpace + '空间。'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSilent(false)
              setPosture('')
              setSpace('')
            }}
          >
            放宽条件
          </button>
        </div>
      )}
      {allowed && indoor && kind !== 'other' && (
        <small>{kind === 'walk' ? '轻声走到室外再开始。' : '到室外跑道再开始计时。'}</small>
      )}
      <ReminderSwitch type="activity" />
      <button className={prep.start} disabled={!allowed}>
        <Play size={18} fill="currentColor" />
        开始运动
      </button>
      {onWalk && <Shortcuts before={before} onWalk={onWalk} />}
      {currentStudy(state) && <p>运动期间不计学习时长，结束后回到原任务。</p>}
    </form>
  )
}

function Shortcuts({ before, onWalk }: { before?: string; onWalk: () => void }) {
  const location = useLocation()
  return (
    <div className={prep.shortcuts}>
      <Link to="/move/routes" state={{ ...location.state, before }}>
        <MapPinned size={18} />
        <span>校园步行</span>
      </Link>
      <button type="button" onClick={onWalk}>
        <History size={18} />
        <span>
          刚刚走过<small>补记运动</small>
        </span>
      </button>
      <Link to="/move/review">
        <ChartColumn size={18} />
        <span>运动回顾</span>
      </Link>
    </div>
  )
}
function WalkForm({ now, back }: { now: number; back: () => void }) {
  const { state, send, place } = useApp()
  const navigate = useNavigate()
  const origin = useLocation().state
  const [sport, pick] = useState<Sport>('walk')
  const [name, setName] = useState('')
  const requested = campusTime(origin?.date + 'T12:00')
  const initialEnd = Number.isFinite(requested) && requested < now ? requested : now
  const [from, setFrom] = useState(() => localInput(initialEnd - 300000))
  const [to, setTo] = useState(() => localInput(initialEnd))
  const finish = (feedbackId: string) =>
    origin?.panel === 'report'
      ? navigate('/today/report' + (origin.search ?? ''), {
          replace: true,
          state: { panel: 'report', action: 'updated', feedbackId },
        })
      : origin?.panel === 'trends'
        ? navigate('/today/trends' + (origin.search ?? ''), {
            replace: true,
            state: { feedbackId },
          })
        : navigate('/today', { state: { feedbackId } })
  const start = campusTime(from)
  const end = campusTime(to)
  const issue = walkIssue(state, start, end, now)
  const conflict = issue ? timeConflict(state, start, end, now) : undefined
  const merged = sport === 'walk' && conflict && mergeWalk(state, start, end, now)
  const period = (from: number, to: number) =>
    localInput(from).replace('T', ' ') + ' – ' + localInput(to).replace('T', ' ')
  const study =
    !conflict &&
    end > start &&
    end <= now &&
    state.studies.find((v) =>
      v.runningSpans.some((span) => span.start < end && start < (span.end ?? now)),
    )
  const span = study && study.runningSpans.find((v) => v.start < end && start < (v.end ?? now))
  return (
    <form
      className={styles.card}
      onSubmit={(e) => {
        e.preventDefault()
        if (issue) return
        const id = send(
          sport === 'walk'
            ? { type: 'logWalk', start, end, place }
            : { type: 'logSport', kind: sport, name, start, end, place },
        )
        finish('a-' + id)
      }}
    >
      <div className={prep.logSports}>
        <label>
          补记项目
          <select
            value={sport}
            onChange={(e) => {
              pick(e.target.value as Sport)
              setName('')
            }}
          >
            <option value="walk">步行</option>
            <option value="run">跑步</option>
            <option value="ball">球类</option>
            <option value="other">自由运动 / 其他</option>
          </select>
        </label>
        {sport !== 'walk' && (
          <label>
            项目名称（选填）
            <input
              value={name}
              maxLength={60}
              placeholder={sport === 'ball' ? '例如，羽毛球' : '例如，骑行'}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
      </div>
      <div className={styles.fields}>
        <label>
          开始时间
          <input
            type="datetime-local"
            required
            max={localInput(now)}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          结束时间
          <input
            type="datetime-local"
            required
            max={localInput(now)}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      {issue ? (
        <div>
          <p role="alert">{issue}</p>
          {conflict && <ConflictLink conflict={conflict} />}
          {study && span && (
            <p>
              {study.title} · {period(span.start, span.end ?? now)}
            </p>
          )}
          {merged && (
            <ConfirmButton
              label="合并步行"
              message={
                '保留原记录和感受，合并为 ' +
                period(merged.from, merged.to) +
                '，共 ' +
                timerText((merged.to - merged.from) / 1000) +
                '。重叠时间只计算一次。'
              }
              confirm={() => {
                send({ type: 'logWalk', start, end, place, mergeId: merged.row.id })
                finish(merged.row.id)
              }}
            />
          )}
        </div>
      ) : (
        <p role="status">
          {name.trim() || labels[sport]} {(end - start) / 60000} 分钟，将计入结束当天的运动时长。
        </p>
      )}
      <div className={styles.bottom}>
        <button className={styles.link} type="button" onClick={back}>
          <Undo2 size={16} />
          返回计时设置
        </button>
        <button className={styles.start} disabled={!!issue}>
          <Check size={18} />
          {sport === 'walk' ? '保存步行' : '保存运动'}
        </button>
      </div>
    </form>
  )
}

function TodayMoves({ now }: { now: number }) {
  const { state } = useApp()
  const { movement, moveSec } = dailySummary(state, now)
  movement.sort((a, b) => (b.endedAt ?? b.createdAt) - (a.endedAt ?? a.createdAt))
  if (!movement.length) return null
  return (
    <section className={styles.card}>
      <div className={styles.line}>
        <h2>
          <Clock3 size={18} />
          今日运动
        </h2>
        <b>{movement.some((a) => a.actualSec !== null) ? timerText(moveSec) : '时长待补'}</b>
      </div>
      {movement.map((a) => (
        <Link key={a.id} className={styles.line} to={'/records/' + a.id}>
          <span>
            {timeOf(a.endedAt ?? a.createdAt)} · {labels[a.kind]}
            {a.name && ' · ' + a.name}
          </span>
          <span>
            {a.actualSec === null ? '补时长' : timerText(a.actualSec)} <ChevronRight size={16} />
          </span>
        </Link>
      ))}
    </section>
  )
}

export function Move() {
  return <MoveHome key={useLocation().key} />
}
function MoveHome() {
  const { state, place } = useApp()
  const now = useNow()
  const location = useLocation()
  const origin = location.state
  const session = useMoveSession()
  const [directed] = useState(
    () =>
      session.current.entry !== location.key &&
      (!!origin?.suggestedKind || new URLSearchParams(location.search).has('exercise')),
  )
  const [category, select] = useState<Category>(
    directed ? 'regular' : (session.current.category ?? 'regular'),
  )
  const [scene, setScene] = useState(session.current.scene ?? '全部')
  useLayoutEffect(() => {
    const memory = session.current
    memory.entry = location.key
    if (!directed && memory.top !== undefined)
      window.scrollTo({ top: memory.top, behavior: 'instant' })
    return () => {
      memory.top = window.scrollY
    }
  }, [session, directed, location.key])
  useLayoutEffect(() => {
    session.current.category = category
    session.current.scene = scene
  }, [session, category, scene])
  const [editing, setEditing] = useState(false)
  const [log, setLog] = useState(origin?.panel === 'trends' || origin?.panel === 'report')
  const active = currentActivity(state)
  if (active?.kind === 'reach') return <Navigate replace to="/move/reach" />
  if (active && isMove(active)) return <Navigate replace to={'/move/' + active.id} />
  const quiet = place === 'dorm' || prefersQuiet(state, place, now)
  const heading = active
    ? '先回到当前活动'
    : log
      ? '补记运动'
      : quiet
        ? '安静地动一动'
        : '今天也要动一动！'
  return (
    <Lake now={now} heading={heading} summary={!log && !active} editGoal={() => setEditing(true)}>
      {active ? (
        <Ongoing />
      ) : (
        <>
          {!log && (
            <Categories selected={category} select={select} regularCount={exercises.length} />
          )}
          <div className={prep.columns}>
            {log ? (
              <WalkForm now={now} back={() => setLog(false)} />
            ) : (
              <>
                <div hidden={category !== 'regular'}>
                  <Setup
                    key={location.search}
                    quiet={quiet}
                    directed={directed}
                    onWalk={category === 'regular' ? () => setLog(true) : undefined}
                  />
                </div>
                {category !== 'regular' && (
                  <div className={prep.setup}>
                    <Catalog category={category} scene={scene} setScene={setScene} />
                    <Shortcuts onWalk={() => setLog(true)} />
                  </div>
                )}
              </>
            )}
            {!log && (
              <aside className={prep.side}>
                <Suggestion now={now} games={category === 'games'} />
                <WeeklyGoal now={now} edit={editing} setEdit={setEditing} />
                <GrowthLink now={now} />
              </aside>
            )}
          </div>
          <Ongoing />
          {!log && (
            <div className={prep.history}>
              <TodayMoves now={now} />
            </div>
          )}
        </>
      )}
    </Lake>
  )
}
