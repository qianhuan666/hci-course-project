import { useState, useRef, useEffect, useCallback } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Leaf,
  Apple,
  Play,
  Pause,
  Square,
  Sprout,
} from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { missingPart } from '../../domain/framing'
import { practiceDays } from '../../domain/selectors/coachGrowth'
import { elapsed, timerText } from '../../domain/time'
import { currentActivity, currentStudy } from '../../domain/selectors'
import { CampusHeader } from '../../ui/Campus'
import campus from '../../ui/Campus.module.css'
import { Ongoing } from '../../ui/common'
import { CoachCue } from '../../ui/CoachCue'
import { CameraGuide } from '../../ui/CameraGuide'
import { BeforeFeeling } from '../../ui/Feedback'
import { Fullscreen } from '../../ui/Fullscreen'
import { useAssistant, usePauseCameraForChat } from '../ai/Assistant'
import { Cadence, pace } from '../../domain/coach'
import { sample } from '../../domain/mirror'
import type { Landmark } from '../../domain/posture'
import {
  lessons,
  routines,
  fullBody,
  jointsFor,
  StudioTracker,
  GestureControl,
  type StudioFrame,
  type Gesture,
  type Routine,
  type Target,
} from '../../domain/studio'
import { Skeleton } from './ExerciseRecognition'
import { Results } from './Workout'
import { Buddy } from './Mirror'
import css from './Studio.module.css'

const groups = [...new Set(routines.map((id) => lessons[id][1]))]
const instructions: Record<Gesture, string> = {
  start: '开始训练',
  next: '切换动作',
  chat: '打开杉团',
  pause: '暂停训练',
}
const periods = [1800, 1250, 900]
function Guide({ id, target, beat }: { id: Routine; target?: Target; beat?: number }) {
  const [preview, advance] = useState(0)
  const step = beat ?? preview
  const paced = beat !== undefined
  useEffect(() => {
    if (paced || target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => advance((s) => s + 1), 1450)
    return () => window.clearInterval(timer)
  }, [target, paced])
  const rest = !target && step % 2 === 1
  const right = Math.floor(step / 2) % 2 === 1
  if (fullBody(id)) {
    const heel = id === 'heel' && !rest
    const lunge = id === 'lunge' && !rest
    const hip = lunge ? 152 : heel ? 113 : 130
    const leg = rest
      ? 'M110 130 L95 175 L92 218 h-15'
      : heel
        ? 'M110 113 L113 159 L112 204 L95 218'
        : lunge
          ? 'M110 152 L52 152 L50 218 h-15'
          : id === 'sideLift'
            ? 'M110 130 L76 156 L35 180 h-15'
            : id === 'step'
              ? 'M110 130 L80 175 L53 218 h-15'
              : id === 'march'
                ? 'M110 130 L68 159 L84 198 h-15'
                : 'M110 130 L60 126 L62 177 h-15'
    return (
      <svg className={css.figure} viewBox="0 0 220 240" aria-label={lessons[id][0] + '示范'}>
        <ellipse cx="110" cy="221" rx="94" ry="7" fill="#346953" opacity=".22" />
        <g
          transform={right && !heel ? 'translate(220 0) scale(-1 1)' : undefined}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {!heel && (
            <path
              d={lunge ? 'M110 152 L155 186 L177 218 h15' : 'M110 130 L124 176 L128 218 h15'}
              stroke="#254842"
              strokeWidth="13"
            />
          )}
          <path d={leg} stroke="#a95224" strokeWidth="14" />
          <g transform={'translate(0 ' + (hip - 130) + ')'}>
            <path d="M74 122 L88 75 H132 L146 122" stroke="#254842" strokeWidth="13" />
            <rect x="86" y="64" width="48" height="73" fill="#168568" rx="15" />
            <circle cx="110" cy="41" r="24" fill="#fffbe7" stroke="#254842" strokeWidth="4" />
            <path d="M99 39v3 M119 39v3 M106 49q4 4 8 0" stroke="#254842" strokeWidth="4" />
          </g>
        </g>
      </svg>
    )
  }
  const high = sample(-65),
    low = sample(55)
  const side =
    target ??
    (id === 'copy' || id === 'beat'
      ? (['up', 'left', 'wide', 'right'] as const)[Math.floor(step / 2) % 4]
      : ['leaves', 'alternate'].includes(id)
        ? right
          ? 'right'
          : 'left'
        : undefined)
  const pose = rest
    ? low
    : side === 'left'
      ? { left: high.left, right: low.right }
      : side === 'right'
        ? { left: low.left, right: high.right }
        : side === 'wide' || id === 'seated' || id === 'open'
          ? sample(0)
          : id === 'bend'
            ? sample(-20)
            : id === 'fruit'
              ? low
              : high
  const transform = rest
    ? undefined
    : id === 'bend'
      ? 'rotate(' + (right ? 14 : -14) + 'deg)'
      : id === 'fruit'
        ? 'translateX(' + (right ? 18 : -18) + '%)'
        : undefined
  return (
    <div className={css.demo} style={{ transform }}>
      <Buddy frame={pose} />
    </div>
  )
}
type Frame = { points: readonly Landmark[]; view?: StudioFrame; width: number; height: number }
export default function Studio() {
  const { state, send, place, services, moveDraft } = useApp()
  const { open } = useAssistant()
  const now = useNow()
  const activity = currentActivity(state)
  const [params] = useSearchParams()
  const [chosen, pick] = useState<Routine>(
    () => routines.find((k) => k === params.get('routine')) ?? 'lift',
  )
  const id = activity?.campus ?? chosen
  const [name, group, tip] = lessons[id]
  const options = routines.filter((k) => lessons[k][1] === group)
  const [before, feel] = useState<string>()
  const [review, finish] = useState(false)
  const [count, setCount] = useState(() =>
    activity && moveDraft.current?.id === activity.id ? moveDraft.current.count : undefined,
  )
  const [cadence] = useState(() => new Cadence())
  const [frame, draw] = useState<Frame>()
  const [status, setStatus] = useState<'off' | 'loading' | 'on'>('off')
  const [notice, tell] = useState('')
  const [speed, tempo] = useState(1)
  const [beat, flash] = useState(0)
  const lit = beat % 2 === 0
  const [hands, enable] = useState(false)
  const [pending, confirm] = useState<Gesture>()
  const gestures = useRef(new GestureControl())
  const video = useRef<HTMLVideoElement>(null)
  const controller = useRef<AbortController | null>(null)
  const tracker = useRef<StudioTracker | null>(null)
  const beatStart = useRef(0)
  const active = activity?.status === 'active'
  const training = !!activity?.campus
  const running = active && training
  const camera = status === 'on'
  const duration = activity ? elapsed(activity.runningSpans, now) : 0
  const release = useCallback(
    (message = '') => {
      controller.current?.abort()
      controller.current = null
      tracker.current = null
      cadence.interrupt()
      draw(undefined)
      setStatus('off')
      tell(message)
      confirm(undefined)
      enable(false)
    },
    [cadence],
  )
  usePauseCameraForChat(() => {
    if (!controller.current) return false
    release('打开聊天后相机已关闭。')
    return true
  })
  useEffect(() => {
    const stop = () => {
      if (controller.current) release('已离开画面，相机已关闭。')
    }
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', stop)
    return () => {
      controller.current?.abort()
      controller.current = null
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', stop)
    }
  }, [release])
  useEffect(() => {
    if (!running || id !== 'beat') return
    beatStart.current = performance.now()
    const t = window.setInterval(
      () => flash(Math.floor(((performance.now() - beatStart.current) * 2) / periods[speed]!)),
      90,
    )
    return () => window.clearInterval(t)
  }, [id, running, speed])
  function start() {
    if (activity) return
    tracker.current = new StudioTracker(id)
    setCount(undefined)
    send({
      type: 'startActivity',
      kind: 'other',
      campus: id,
      name,
      plannedSec: null,
      before,
      place,
    })
    window.scrollTo(0, 0)
  }
  function pause() {
    if (!activity) return
    release()
    send({ type: active ? 'pauseActivity' : 'resumeActivity', activityId: activity.id })
  }
  function choose(k: Routine) {
    gestures.current = new GestureControl()
    if (k === 'heel') release()
    pick(k)
    confirm(undefined)
    draw(undefined)
    tell('')
  }
  const process = useRef<(points: readonly Landmark[], at: number) => void>(() => {})
  process.current = (points, at) => {
    const el = video.current
    if (!el || !controller.current) return
    const gesture = hands ? gestures.current.update(points, at, running) : undefined
    confirm(gesture?.candidate)
    if (gesture?.confirmed) {
      confirm(undefined)
      switch (gesture.candidate) {
        case 'start':
          start()
          return
        case 'next':
          choose(options[(options.indexOf(id) + 1) % options.length]!)
          return
        case 'chat':
          open({ mode: 'chat', scene: 'move' })
          return
        case 'pause':
          pause()
          return
      }
    }
    const width = el.videoWidth || 640,
      height = el.videoHeight || 480
    let view: StudioFrame | undefined
    if (running && activity) {
      const current = (tracker.current ??= new StudioTracker(id, count))
      const old = current.count
      // Never score a pending command as a repetition.
      view = current.update(gesture ? [] : points, at, lit)
      if (view.ready && (count === undefined || view.count !== old)) {
        if (view.count !== old) cadence.record(at)
        moveDraft.current = { id: activity.id, count: view.count, source: 'pose' }
        setCount(view.count)
      }
    }
    draw({ points, view, width, height })
  }
  function connect() {
    const el = video.current
    if (!el || document.hidden || controller.current) return
    const token = (controller.current = new AbortController())
    setStatus('loading')
    tell('')
    const fail = (message: string) => {
      if (!token.signal.aborted) release(message)
    }
    void services
      .postureCamera(el, 95)
      .start(
        token.signal,
        (points, at) => {
          if (!token.signal.aborted) process.current(points, at)
        },
        (reason) =>
          fail(
            reason === 'denied'
              ? '相机未获授权，可以继续计时。'
              : reason === 'model'
                ? '本地模型未加载，仍可看示范或计时。'
                : '相机不可用，请检查设备占用。',
          ),
        () => {
          if (!token.signal.aborted) setStatus('on')
        },
      )
      .catch(() => fail('相机启动失败，可以仅计时。'))
  }
  if (activity && !training)
    return (
      <div className={campus.page}>
        <Ongoing />
      </div>
    )
  if (review && activity)
    return (
      <div className={campus.page} data-focus>
        <Results
          activity={activity}
          now={now}
          count={count}
          rhythm={pace(cadence.intervals)}
          back={() => finish(false)}
        />
      </div>
    )
  const view = frame?.view
  const issue = camera && !training && frame ? missingPart(frame.points, jointsFor(id)) : ''
  const guide = !pending && (!!view?.countdown || view?.lost || !!issue)
  const hint = pending
    ? '保持手势确认「' + instructions[pending] + '」，放下取消'
    : notice ||
      (status === 'loading'
        ? '正在连接本机相机…'
        : !running && training
          ? '训练已暂停 · 相机已关闭'
          : issue || view?.hint || tip)
  const growth = training ? 0 : practiceDays(state.activities)
  const target = view?.goal
  return (
    <div
      className={training ? campus.page + ' ' + css.session : campus.page}
      data-focus={training || undefined}
    >
      {!training && <CampusHeader title="体感练习室" now={now} />}
      <header className={css.bar}>
        {training ? (
          <>
            <b>{name}</b>
            <strong role="timer">{timerText(duration)}</strong>
            <Fullscreen />
          </>
        ) : (
          <>
            <Link to="/move">
              <ArrowLeft size={18} />
              返回运动
            </Link>
            <Link to="/today/report">
              <Sprout size={19} />
              杉团成长记 · {growth} 天
            </Link>
          </>
        )}
      </header>
      {!training && (
        <nav className={css.groups} aria-label="练习场景">
          {groups.map((g) => (
            <button
              key={g}
              aria-pressed={group === g}
              onClick={() => choose(routines.find((k) => lessons[k][1] === g)!)}
            >
              {g}
            </button>
          ))}
        </nav>
      )}
      <div className={css.layout} data-training={training}>
        <div className={css.stage} data-camera={camera}>
          <video muted playsInline ref={video} aria-label="体感练习镜像" />
          {camera ? (
            <>
              {frame && (
                <Skeleton
                  required={jointsFor(id)}
                  frame={{ ...frame, pose: { valid: true, count: 0, phase: 'start' } }}
                />
              )}
              {guide && (
                <CameraGuide
                  full={fullBody(id)}
                  countdown={view?.countdown}
                  lost={view?.lost || !!issue}
                />
              )}
              {target && frame && (
                <svg className={css.targets} viewBox={'0 0 ' + frame.width + ' ' + frame.height}>
                  <g
                    transform={
                      'translate(' +
                      target.x * frame.width +
                      ' ' +
                      target.y * frame.height +
                      ') scale(' +
                      frame.height / 390 +
                      ')'
                    }
                  >
                    <circle
                      r="25"
                      fill={view?.active ? '#ffe797' : '#024f43'}
                      stroke="#fff"
                      strokeWidth="2"
                    />
                    {id === 'fruit' ? (
                      <Apple x={-15} y={-15} size={30} fill="#ff9079" color="#642f26" />
                    ) : (
                      <Leaf x={-15} y={-15} size={30} fill="#bce98b" color="#275d2c" />
                    )}
                  </g>
                </svg>
              )}
              <b className={css.badge}>相机已开启</b>
              <CoachCue cue={hint} count={count} />
            </>
          ) : (
            <>
              <Guide key={id} id={id} beat={running && id === 'beat' ? beat : undefined} />
              <b className={css.badge}>
                {id === 'heel' ? '侧面示范' : fullBody(id) ? '全身入镜' : '上半身入镜'}
              </b>
            </>
          )}
          {id === 'beat' && running && (
            <span className={css.pulse} data-lit={lit}>
              {lit ? '跟拍' : '准备'}
            </span>
          )}
        </div>
        <section className={css.side}>
          {!training ? (
            <>
              <div className={css.options}>
                {options.map((k) => (
                  <button key={k} aria-pressed={k === id} onClick={() => choose(k)}>
                    {lessons[k][0]}
                  </button>
                ))}
              </div>
              <h2>{name}</h2>
            </>
          ) : (
            <>
              {camera && (id === 'copy' || id === 'beat') && (
                <Guide id={id} target={view?.target} />
              )}
              <strong className={css.big}>
                {count === undefined ? (camera ? '准备中' : '仅计时') : count + ' 次'}
              </strong>
            </>
          )}
          <strong role="status" className={css.tip}>
            {hint}
          </strong>
          {id === 'beat' && (
            <div className={css.options}>
              {['慢速', '标准', '轻快'].map((label, i) => (
                <button key={label} aria-pressed={speed === i} onClick={() => tempo(i)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {!training && (
            <>
              <small>
                {id === 'heel'
                  ? '此动作提供示范与计时，脚尖不易看清，暂不计次。'
                  : '相机可选，仅在本机识别，不录音、不上传画面。'}
                {id !== 'heel' &&
                  (id === 'bend' || id === 'fruit'
                    ? '请让肩膀和髋部入镜。'
                    : fullBody(id)
                      ? '请留出迈步空间，确保髋、膝和脚踝入镜。'
                      : '请让肩、肘和手腕都入镜。')}
                {currentStudy(state) && '开始后会暂停学习。'}
              </small>
              <BeforeFeeling value={before} onChange={feel} />
            </>
          )}
          {camera && (
            <label className={css.gesture}>
              <input
                type="checkbox"
                checked={hands}
                onChange={(e) => {
                  gestures.current = new GestureControl()
                  enable(e.target.checked)
                  confirm(undefined)
                }}
              />
              启用手势控制
            </label>
          )}
          {hands && (
            <small>
              {running ? '双臂交叉暂停。' : '双手分开举高开始，右手来回挥动换示范。'}
              双手在头顶合拢呼出杉团。静止手势保持约 1.4 秒确认，放下可取消。
            </small>
          )}
        </section>
      </div>
      <div className={css.dock}>
        {(!training || active) && id !== 'heel' && (
          <button className="secondary" onClick={() => (status === 'off' ? connect() : release())}>
            {status === 'off' ? <Camera /> : <CameraOff />}
            {camera ? '关闭相机' : status === 'loading' ? '取消开启' : '开启相机'}
          </button>
        )}
        {!training ? (
          <button onClick={start} disabled={status === 'loading'}>
            <Play />
            开始训练
          </button>
        ) : (
          <>
            <button onClick={pause}>
              {active ? <Pause /> : <Play />}
              {active ? '暂停' : '继续'}
            </button>
            <button
              className="secondary"
              onClick={() => {
                release()
                if (active) send({ type: 'pauseActivity', activityId: activity!.id })
                finish(true)
                window.scrollTo(0, 0)
              }}
            >
              <Square />
              结束训练
            </button>
          </>
        )}
      </div>
      {!training && (
        <small>
          成长按已保存的陪练天数累计，同一天只记一次，休息不会清零。镜头只估算动作，按舒适幅度练习，可随时停止。
        </small>
      )}
    </div>
  )
}
