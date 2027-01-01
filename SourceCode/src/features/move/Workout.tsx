import { lessons } from '../../domain/studio'
import { CoachCue } from '../../ui/CoachCue'
import { CoachReview } from '../ai/CoachReview'
import { Choices } from '../../ui/Feedback'
import { pace } from '../../domain/coach'
import { CameraGuide } from '../../ui/CameraGuide'
import { activityLimit } from '../../domain/selectors/conflicts'
import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import {
  ArrowLeft,
  Camera,
  CameraOff,
  ChevronDown,
  Footprints,
  Pause,
  Play,
  Square,
  Flag,
  Maximize2,
  ShieldCheck,
} from 'lucide-react'
import type { Activity } from '../../domain/model'
import { useApp } from '../../app/state'
import { currentStudy } from '../../domain/selectors'
import { goalsAt } from '../../domain/selectors/progress'
import { routeLabel } from '../../domain/selectors/routes'
import { elapsed, timerText } from '../../domain/time'
import { AvatarSlot, labels, ConfirmButton } from '../../ui/common'
import { Fullscreen } from '../../ui/Fullscreen'
import { MoveProgress, WeekValue } from './Lake'
import { Skeleton, useRecognition, recognitionMode } from './ExerciseRecognition'
import campus from '../../ui/Campus.module.css'
import squat from './squat.svg'
import jump from './jack.svg'
import css from './ExerciseRecognition.module.css'

function CountField({ activityId }: { activityId: string }) {
  const { services } = useApp()
  const [value, setValue] = useState('')
  const [status, setStatus] = useState('')
  const [source, setSource] = useState<'manual' | 'pose'>('manual')
  const counter = useRef<ReturnType<typeof services.counter> | null>(null)
  useEffect(() => {
    const adapter = services.counter()
    counter.current = adapter
    const controller = new AbortController()
    const stop = () => {
      controller.abort()
      adapter.stop()
    }
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    adapter
      .start(
        activityId,
        (event) => {
          if (controller.signal.aborted) return
          if (event.type === 'sample') {
            setSource(event.source)
            setValue(String(event.count))
          } else if (event.type === 'status') setStatus(event.state)
        },
        controller.signal,
      )
      .catch(() => {
        if (!controller.signal.aborted) setStatus('unavailable')
      })
    return () => {
      stop()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [activityId, services])
  return (
    <label>
      动作次数（选填）
      <input type="hidden" name="countSource" value={source} />
      <input
        name="count"
        value={value}
        onChange={(e) => {
          const raw = e.target.value
          setSource('manual')
          setValue(raw)
          counter.current?.input?.(raw === '' ? NaN : Number(raw))
        }}
        min="0"
        max="999999"
        type="number"
        placeholder="手动填写"
      />
      {status && status !== 'ready' && <small>可手动填写次数</small>}
    </label>
  )
}

function RouteInfo({
  activity,
  seconds,
  review = false,
}: {
  activity: Activity
  seconds: number
  review?: boolean
}) {
  const { send } = useApp()
  const route = activity.route
  if (!route) return null
  const remaining = route.minutes * 60 - seconds
  return (
    <section className={css.route} aria-label="校园步行进度">
      <div>
        <b>{route.checkedOn ? '校园步行' : '校园步行 · 内部演示'}</b> · {routeLabel(route)}
        {route.roundTrip ? ' · 原路返回' : ''}
        {route.turnSec !== undefined ? (
          <p role="status">
            已于计时 {timerText(route.turnSec)} 折返，沿原路回到{route.stops[0]}。
          </p>
        ) : (
          route.roundTrip && (
            <p role="status">
              {remaining <= 0
                ? '已到预计折返时间，可原路返回。'
                : '距预计折返还有 ' + timerText(remaining)}
            </p>
          )
        )}
        {review && <p>预计 {activity.plannedSec! / 60} 分钟，仅按下方确认的实际时长统计。</p>}
      </div>
      {!review && route.turnSec === undefined && (
        <button onClick={() => send({ type: 'turnBack', activityId: activity.id })}>
          现在折返
        </button>
      )}
    </section>
  )
}

type SessionProps = { activity: Activity; now: number }
function title(a: Activity) {
  return a.kind === 'other' && a.name ? a.name : labels[a.kind]
}
function percent(seconds: number, activity: Activity) {
  return activity.plannedSec ? Math.min(100, Math.floor((seconds * 100) / activity.plannedSec)) : 0
}
export function Results({
  activity,
  now,
  count,
  rhythm,
  back,
}: {
  activity: Activity
  now: number
  count?: number
  rhythm: string
  back: () => void
}) {
  const { send, state, confirmSession, moveDraft } = useApp()
  const navigate = useNavigate()
  const seconds = elapsed(activity.runningSpans, now)
  const [value, setValue] = useState(String(Math.min(seconds, 86400)))
  const [answer, adjust] = useState(count === undefined ? '' : String(count))
  const [feeling, choose] = useState<string>()
  const [error, setError] = useState(false)
  const limit = activityLimit(state, activity)
  const actual = Number(value)
  const valid = value !== '' && Number.isInteger(actual) && actual >= 0 && actual <= limit
  const mode = recognitionMode(activity)
  const steps = mode === 'steps'
  const study = currentStudy(state)
  const to = study ? '/study/' + study.id : activity.campus ? '/move' : '/today'
  return (
    <section className={css.result} aria-label="运动成果">
      <div className={css.resultHeading}>
        <div>
          <span>
            <Flag size={17} />
            本次运动 · {title(activity)}
          </span>
          <h1>核对运动记录</h1>
        </div>
        <div className={css.mascot}>
          <AvatarSlot pose="move" />
        </div>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!valid) return
          const data = new FormData(event.currentTarget)
          const manual = data.get('count')
          const saved = confirmSession(
            {
              type: 'confirmActivity',
              activityId: activity.id,
              seconds: actual,
              source: 'timer',
              corrected: seconds !== actual,
              count:
                count !== undefined && !steps
                  ? Number(answer)
                  : (count ?? (manual ? Number(manual) : null)),
              countCorrected: count !== undefined && !steps && Number(answer) !== count,
              countSource:
                count !== undefined
                  ? steps
                    ? 'sensor'
                    : 'pose'
                  : manual
                    ? data.get('countSource') === 'pose'
                      ? 'pose'
                      : 'manual'
                    : undefined,
            },
            feeling,
          )
          if (!saved) {
            setError(true)
            return
          }
          navigate(to, { replace: true, state: { feedbackId: activity.id } })
        }}
      >
        <div className={css.metrics}>
          <div>
            <b>{valid ? timerText(actual) : '—'}</b>
            {actual === seconds ? '运动时长' : '修正时长'}
          </div>
          {count !== undefined && (
            <div>
              <b>
                {count} {steps ? '步' : '次'}
              </b>
              {steps ? '传感器估算' : '视频计数'}
            </div>
          )}
          {activity.plannedSec !== null && (
            <div>
              <b>{valid ? percent(actual, activity) + '%' : '—'}</b>计划完成度
            </div>
          )}
        </div>
        {count !== undefined && !steps && (
          <CoachReview
            action={
              activity.campus ? lessons[activity.campus][0] : mode === 'squat' ? '深蹲' : '开合跳'
            }
            recognized={count}
            total={answer === '' ? null : Number(answer)}
            seconds={valid ? actual : -1}
            feeling={feeling}
            rhythm={rhythm}
          >
            <label>
              本人核对次数
              <input
                type="number"
                required
                min="0"
                max="999999"
                value={answer}
                onChange={(e) => adjust(e.target.value)}
              />
            </label>
            <span>练完感觉如何？可跳过</span>
            <Choices after value={feeling} choose={(v) => choose(v === feeling ? undefined : v)} />
          </CoachReview>
        )}
        {(mode || activity.campus) && count === undefined && (
          <p>本次仅记录运动时长，未采集到{steps ? '步数' : '动作次数'}。</p>
        )}
        {activity.plannedSec !== null && (
          <div className={css.goal}>
            <span>计划 {activity.plannedSec / 60} 分钟</span>
            <span>原计时 {timerText(seconds)}</span>
          </div>
        )}
        {goalsAt(state, now)?.current && valid && (
          <div className={css.goal}>
            <span>保存后本周目标进度</span>
            <b>
              <WeekValue now={now} extra={actual} />
            </b>
          </div>
        )}
        <RouteInfo activity={activity} seconds={seconds} review />
        <details>
          <summary>
            修改运动记录 <ChevronDown size={18} />
          </summary>
          <label>
            实际时长（秒）
            <input
              type="number"
              min="0"
              max={limit}
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          {!mode && count === undefined && <CountField activityId={activity.id} />}
        </details>
        {!valid && (
          <p role="alert">
            请输入 0 至 {limit} 之间的整数秒数。{limit < 86400 && '请核对关联学习间歇。'}
          </p>
        )}
        {error && <p role="alert">记录尚未保存，输入已保留。请检查本机存储后重试。</p>}
        {study && <p>保存后返回学习任务「{study.title}」</p>}
        <button disabled={!valid} className={css.save}>
          保存记录
        </button>
        <div className={css.links}>
          <button type="button" className="secondary" onClick={back}>
            返回计时
          </button>
          <ConfirmButton
            label="放弃记录"
            message="放弃这次运动的时长和计数？"
            confirm={() => {
              moveDraft.current = null
              send({ type: 'discardActivity', activityId: activity.id })
              navigate(to, { replace: true })
            }}
          />
        </div>
      </form>
    </section>
  )
}

export function Workout({ activity, now }: SessionProps) {
  const { send, state } = useApp()
  const [immersive, setImmersive] = useState(true)
  const [review, setReview] = useState(false)
  const active = activity.status === 'active'
  const seconds = elapsed(activity.runningSpans, now)
  const tracker = useRecognition(activity, active && !review && immersive)
  const { mode, video, status, started, frame, count, message } = tracker
  const camera = mode === 'squat' || mode === 'jumping-jack'
  const steps = mode === 'steps'
  const progress = percent(seconds, activity)
  const study = currentStudy(state)
  const heading = title(activity) + ' · ' + (active ? '计时中' : '已暂停')
  const toggleView = () => {
    tracker.stop()
    setImmersive(!immersive)
    window.scrollTo(0, 0)
  }
  const showCamera = camera && status === 'running'
  const label = mode === 'squat' ? '深蹲' : '开合跳'
  const time = (
    <strong className={css.timer} role="timer">
      {timerText(seconds)}
    </strong>
  )
  const number =
    count !== undefined ? (
      <strong className={css.count} key={count} aria-live={camera ? 'polite' : 'off'}>
        {count} <small>{steps ? '步' : '次'}</small>
      </strong>
    ) : null
  if (review)
    return (
      <div className={campus.page} data-focus>
        <Results
          rhythm={pace(tracker.cadence.intervals)}
          activity={activity}
          count={count}
          now={now}
          back={() => setReview(false)}
        />
      </div>
    )
  return (
    <div className={campus.page} data-focus={immersive || undefined}>
      <section
        aria-label="自动动作识别"
        data-camera={camera}
        data-embedded={!immersive}
        data-sport={activity.kind}
        data-running={active}
        data-route={!!activity.route}
        className={css.room}
      >
        <div className={css.bar}>
          <button onClick={toggleView}>
            {immersive ? (
              <>
                <ArrowLeft />
                退出沉浸
              </>
            ) : (
              <>
                <Maximize2 />
                进入沉浸
              </>
            )}
          </button>
          <h1 title={heading}>{heading}</h1>
          {immersive ? <Fullscreen /> : <Link to="/today">返回今天</Link>}
        </div>
        <div className={css.stage}>
          {camera ? (
            <div className={css.viewport} data-live={showCamera}>
              <video ref={video} muted playsInline aria-label="动作识别取景画面" />
              {showCamera && frame && <Skeleton frame={frame} mode={mode} />}
              {showCamera && (!frame?.pose.valid || frame?.pose.countdown) ? (
                <CameraGuide full lost={!frame?.pose.valid} countdown={frame?.pose.countdown} />
              ) : null}
              {!showCamera && (
                <div className={css.invite}>
                  <div className={css.guide}>
                    <i />
                    <i />
                    <i />
                    <i />
                    <img src={mode === 'squat' ? squat : jump} alt="" />
                  </div>
                  <b>{status === 'starting' ? '正在准备摄像头…' : '固定设备，让全身入镜'}</b>
                  <span>
                    <ShieldCheck size={15} />
                    仅在本机分析，不录制或保存画面
                  </span>
                </div>
              )}
              {showCamera && <CoachCue cue={message} count={count} />}
              {showCamera && <span className={css.live}>相机已开启</span>}
            </div>
          ) : (
            <div className={css.trail}>
              <AvatarSlot pose="move" />
            </div>
          )}
          <div className={css.data}>
            {camera ? (
              <>
                <div className={css.title}>视频识别 · {label}</div>
                {number || <strong className={css.wait}>{started ? '准备中' : '仅计时'}</strong>}
                {time}
                <div className={css.cheer}>
                  <AvatarSlot pose="move" />
                </div>
              </>
            ) : (
              <>
                {activity.name && !activity.route && (
                  <span className={css.name}>{activity.name}</span>
                )}
                <div
                  className={css.ring}
                  style={{ background: 'conic-gradient(var(--accent) ' + progress + '%, #fff9 0)' }}
                >
                  <div>
                    {time}
                    {number || <b>{activity.plannedSec ? progress + '%' : '自由运动'}</b>}
                  </div>
                </div>
              </>
            )}
            <MoveProgress activity={activity} seconds={seconds} />
          </div>
        </div>
        <RouteInfo activity={activity} seconds={seconds} />
        <p className={css.hint} role="status" data-error={status === 'error'}>
          {!active
            ? '计时已暂停' + (mode ? '，继续运动后可重新开启识别。' : '')
            : !immersive
              ? '计时继续，进入沉浸后可开启识别。'
              : message ||
                (steps
                  ? '可选用手机运动传感器估算步数，不读取定位。'
                  : camera
                    ? '可选视频计数，也可以只计时。'
                    : '正在记录运动时长')}
        </p>
        <div className={css.dock}>
          {mode && active && immersive && (
            <button className={css.recognize} onClick={tracker.toggle} aria-pressed={started}>
              {steps ? <Footprints /> : started ? <CameraOff /> : <Camera />}
              {started
                ? status === 'starting'
                  ? '取消开启'
                  : steps
                    ? '关闭计步'
                    : '关闭摄像头'
                : steps
                  ? '开启计步'
                  : '开启视频计数'}
            </button>
          )}
          <button
            onClick={() => {
              tracker.stop()
              send({ type: active ? 'pauseActivity' : 'resumeActivity', activityId: activity.id })
            }}
          >
            {active ? (
              <>
                <Pause />
                暂停
              </>
            ) : (
              <>
                <Play />
                继续
              </>
            )}
          </button>
          <button
            className={css.end}
            onClick={() => {
              tracker.stop()
              if (active) send({ type: 'pauseActivity', activityId: activity.id })
              setReview(true)
              window.scrollTo(0, 0)
            }}
          >
            <Square />
            结束运动
          </button>
        </div>
      </section>
      {!immersive && study?.note && <p>进度便签 · {study.note}</p>}
    </div>
  )
}

export function WorkoutSaved() {
  const { lastSavedMove } = useApp()
  const location = useLocation()
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!lastSavedMove) return
    setVisible(true)
    const timer = window.setTimeout(() => setVisible(false), 2400)
    return () => window.clearTimeout(timer)
  }, [lastSavedMove])
  if (!visible || !lastSavedMove || location.state?.feedbackId !== lastSavedMove) return null
  return (
    <div className={css.success} role="status">
      <AvatarSlot decorative pose="move" />
      <b>完成运动啦！</b>记录已保存
      <i />
      <i />
      <i />
      <i />
    </div>
  )
}
