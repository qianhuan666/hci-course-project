import { useState, useRef, useEffect, useCallback } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Leaf,
  Apple,
  Play,
  Pause,
  Square,
  ArrowLeftRight,
  SlidersHorizontal,
  X,
  Timer,
  Repeat2,
} from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { missingPart } from '../../domain/framing'
import { elapsed, timerText } from '../../domain/time'
import { currentActivity, currentStudy } from '../../domain/selectors'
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
  levels,
  copySet,
  actionWords,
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
import { CampusView, CampusPicker, useCampusView, useChoice } from '../campus/CampusView'
import { campusSites, studyLight, beatPeriods, campusSky } from '../../domain/campusView'

const groups = [...new Set(routines.map((id) => lessons[id][1]))]
const instructions: Record<Gesture, string> = {
  start: '开始训练',
  next: '切换动作',
  chat: '打开杉团',
  pause: '暂停训练',
}
const periods = beatPeriods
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
  const { state: origin } = useLocation()
  const [params, setParams] = useSearchParams()
  const id = activity?.campus ?? routines.find((k) => k === params.get('routine')) ?? 'lift'
  const environment = useCampusView(id)
  const [choosingView, showView] = useState(false)
  const picker = useRef<HTMLDialogElement>(null)
  const settings = useRef<HTMLDialogElement>(null)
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
  const [level, setLevel] = useChoice('games.level', levels, '标准')
  const [showStep, demoStep] = useState<number>()
  const routineSet = copySet(count ?? 0, level)
  const previewing = id === 'copy' && showStep !== undefined
  const [speed, tempo] = useState(1)
  const [mirror, resizeMirror] = useState<'小窗' | '放大' | '隐藏'>('小窗')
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
      demoStep(undefined)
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
    flash(0)
    beatStart.current = performance.now()
    const t = window.setInterval(
      () => flash(Math.floor(((performance.now() - beatStart.current) * 2) / periods[speed]!)),
      90,
    )
    return () => window.clearInterval(t)
  }, [id, running, speed])
  useEffect(() => {
    if (!previewing || showStep === undefined) return
    const next = showStep + 1
    const timer = setTimeout(() => demoStep(next < routineSet.length ? next : undefined), 1300)
    return () => clearTimeout(timer)
  }, [previewing, showStep, routineSet.length])
  function showDialog(dialog: HTMLDialogElement | null) {
    tracker.current = null
    gestures.current = new GestureControl()
    confirm(undefined)
    draw(undefined)
    dialog?.showModal()
  }
  function start() {
    if (activity) return
    if (id === 'copy') demoStep(0)
    tracker.current ??= new StudioTracker(id, 0, level)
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
    demoStep(undefined)
    if (k === 'heel') release()
    tracker.current = null
    setParams({ routine: k }, { replace: true, state: origin })
    picker.current?.close()
    confirm(undefined)
    draw(undefined)
    tell('')
  }
  const process = useRef<(points: readonly Landmark[], at: number) => void>(() => {})
  process.current = (points, at) => {
    if (previewing) return
    const el = video.current
    if (
      !el ||
      !controller.current ||
      choosingView ||
      settings.current?.open ||
      picker.current?.open
    )
      return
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
    if (!activity && !hands) {
      // Carry the countdown into training so there is no second wait.
      view = (tracker.current ??= new StudioTracker(id, 0, level)).update(points, at)
      if (view.ready) start()
    } else if (running && activity) {
      const current = (tracker.current ??= new StudioTracker(id, count, level))
      const old = current.count
      // Never score a pending command as a repetition.
      view = current.update(gesture ? [] : points, at, lit)
      if (view.ready && (count === undefined || view.count !== old)) {
        if (view.count !== old) {
          cadence.record(at)
          if (id === 'copy' && view.count % routineSet.length === 0) demoStep(0)
        }
        moveDraft.current = { id: activity.id, count: view.count, source: 'pose' }
        setCount(view.count)
      }
    }
    draw({ points, view, width, height })
  }
  function connect() {
    resizeMirror('小窗')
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
  const hint = previewing
    ? '看杉团示范 · ' + actionWords[routineSet[showStep]!]
    : pending
      ? '保持手势确认「' + instructions[pending] + '」，放下取消'
      : notice ||
        (status === 'loading'
          ? '正在连接本机相机…'
          : !running && training
            ? '训练已暂停 · 相机已关闭'
            : issue || view?.hint || tip)
  const speedOptions = id === 'beat' && (
    <div className={css.options} role="group" aria-label="节拍速度">
      {['慢速', '标准', '轻快'].map((label, i) => (
        <button key={label} aria-pressed={speed === i} onClick={() => tempo(i)}>
          {label}
        </button>
      ))}
    </div>
  )
  const gestureControl = (
    <label className={css.gesture}>
      <input
        type="checkbox"
        checked={hands}
        onChange={(e) => {
          gestures.current = new GestureControl()
          if (!training) tracker.current = null
          enable(e.target.checked)
          confirm(undefined)
        }}
      />
      启用手势控制
    </label>
  )
  const target = view?.goal
  const collecting = id === 'fruit' || id === 'leaves'
  const mirrorMode = camera ? mirror : '关闭'
  const showCoach = mirrorMode !== '放大'
  const collected = count ?? 0
  const shift =
    frame?.points[11] && frame.points[12]
      ? Math.max(-1, Math.min(1, (0.5 - (frame.points[11].x + frame.points[12].x) / 2) * 4))
      : 0
  return (
    <div className={campus.page + ' ' + css.session} data-focus data-training={training}>
      <header className={css.bar}>
        {training ? (
          <span className={css.state} data-active={active}>
            {active ? '训练中' : '已暂停'}
          </span>
        ) : (
          <Link to={origin?.from ?? '/move'}>
            <ArrowLeft size={18} />
            {origin?.from?.startsWith('/study') ? '返回学习' : origin?.from ? '返回' : '返回运动'}
          </Link>
        )}
        <h1>{name}</h1>
        <div>
          <CampusPicker
            view={environment}
            onOpen={() => {
              showView(true)
              tracker.current = null
              gestures.current = new GestureControl()
              confirm(undefined)
              draw(undefined)
            }}
            onClose={() => showView(false)}
          />
          <Fullscreen autoEnter={training} />
        </div>
      </header>
      <div className={css.layout}>
        <div
          className={css.stage}
          data-camera={camera}
          data-mirror={mirrorMode}
          data-routine={id}
          data-quiet={environment.light}
          data-playing={running}
        >
          <CampusView
            view={environment}
            activity={id}
            pulse={collected}
            beat={id === 'beat' && running ? beat : undefined}
            step={id === 'march' && !environment.fixed ? collected : undefined}
            paused={training && !active}
            sky={campusSky(now)}
            night={studyLight(now) === 'night'}
          />
          {id === 'copy' && <div className={css.podium} data-lit={view?.active} />}
          {id === 'beat' && (
            <div className={css.strip} data-lit={running && lit}>
              {Array.from({ length: 9 }, (_, n) => (
                <i key={n} data-hot={running && n === beat % 9} />
              ))}
            </div>
          )}
          {collecting && (
            <div
              className={css.basket}
              style={{
                left:
                  (camera && mirror === '小窗' ? 77 : 50) +
                  (id === 'fruit' ? shift * (camera && mirror === '小窗' ? 10 : 17) : 0) +
                  '%',
              }}
              aria-hidden="true"
            >
              <svg viewBox="0 0 100 66">
                <path d="M19 34 Q50 -22 81 34" stroke="#6d432d" strokeWidth="7" fill="none" />
                <path d="M6 25 H94 L81 61 H19Z" fill="#e89938" stroke="#76401c" strokeWidth="4" />
                <path
                  d="M19 38 H82 M23 49 H77 M35 27 L39 60 M64 27 L60 60"
                  stroke="#ffcd72"
                  strokeWidth="5"
                />
              </svg>
              <b>{collected}</b>
            </div>
          )}
          <div className={css.mirror}>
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
                    {id === 'fruit' && frame.points[11] && frame.points[12] && (
                      <path
                        d="M-29 0 Q0 29 29 0"
                        fill="#ffcf67"
                        stroke="#744120"
                        strokeWidth="3"
                        transform={
                          'translate(' +
                          (1 - (frame.points[11].x + frame.points[12].x) / 2) * frame.width +
                          ' ' +
                          (target.y * frame.height + frame.height * 0.06) +
                          ') scale(' +
                          frame.height / 390 +
                          ')'
                        }
                      />
                    )}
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
                      <g key={collected} className={id === 'fruit' ? css.falling : css.leaf}>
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
                    </g>
                  </svg>
                )}

                <CoachCue cue={hint} count={count} />
              </>
            ) : null}
          </div>
          {showCoach && (
            <div
              className={css.coach}
              style={
                camera && id === 'fruit'
                  ? { transform: 'translateX(' + shift * 23 + '%)' }
                  : undefined
              }
            >
              <Guide
                key={id}
                id={id}
                target={
                  previewing
                    ? routineSet[showStep]
                    : camera && (id === 'copy' || id === 'beat' || id === 'leaves')
                      ? view?.target
                      : undefined
                }
                beat={running && id === 'beat' ? beat : undefined}
              />
            </div>
          )}
          <b className={css.badge}>
            {camera
              ? '相机已开启'
              : id === 'heel'
                ? '侧面示范'
                : fullBody(id)
                  ? '全身入镜'
                  : '上半身入镜'}
          </b>
          {camera && (
            <div className={css.resize}>
              <button
                aria-label={mirror === '放大' ? '缩小镜像' : '放大镜像'}
                onClick={() => resizeMirror(mirror === '放大' ? '小窗' : '放大')}
              >
                {mirror === '放大' ? '缩小' : '放大'}
              </button>
              <button
                aria-label={mirror === '隐藏' ? '显示镜像' : '隐藏镜像'}
                onClick={() => resizeMirror(mirror === '隐藏' ? '小窗' : '隐藏')}
              >
                {mirror === '隐藏' ? '显示' : '隐藏'}
              </button>
            </div>
          )}
          {camera && collected > 0 && running && (
            <div key={collected} className={css.reward} aria-hidden="true">
              {id === 'leaves' ? (
                <Leaf fill="#e2c641" />
              ) : id === 'fruit' ? (
                <Apple fill={collected % 5 === 0 ? '#ffe569' : '#ff8769'} />
              ) : id === 'copy' ? (
                '模仿成功'
              ) : id === 'beat' ? (
                '好节奏'
              ) : (
                '✦'
              )}
            </div>
          )}
          <span className={css.location}>
            {campusSites.find((s) => s[0] === environment.spot)?.[1]} ·{' '}
            {environment.light ? '静景' : '杉境'}
          </span>
          {id === 'beat' && running && (
            <span className={css.pulse} data-lit={lit}>
              {lit ? '跟拍' : '准备'}
            </span>
          )}
        </div>
        <section className={css.side}>
          {training && camera && mirror === '放大' && (id === 'copy' || id === 'beat') && (
            <Guide id={id} target={previewing ? routineSet[showStep] : view?.target} />
          )}
          <div className={css.metrics}>
            <div>
              <small>
                <Timer size={16} />
                训练时长
              </small>
              <strong role={training ? 'timer' : undefined}>{timerText(duration)}</strong>
            </div>
            <div>
              <small>
                <Repeat2 size={16} />
                动作计次
              </small>
              <strong>
                {count !== undefined
                  ? count + ' 次'
                  : camera
                    ? '准备中'
                    : training || id === 'heel'
                      ? '仅计时'
                      : '0 次'}
              </strong>
            </div>
          </div>
          <strong role="status" className={css.tip}>
            {hint}
          </strong>
          {!training && (
            <small>
              {id === 'heel' ? (
                '此动作提供侧面示范与计时，暂不计次。'
              ) : camera ? (
                hands ? (
                  '双手分开举高开始，右手来回挥动换示范。'
                ) : (
                  '请保持稳定，倒计时结束后自动开始。'
                )
              ) : (
                <>
                  相机仅在本机识别，不录音、不上传画面。
                  {hands ? '可用手势开始。' : '稳定入镜 3 秒后自动开始。'}
                </>
              )}
              {currentStudy(state) && '开始后会暂停学习。'}
            </small>
          )}
          {id === 'copy' && (
            <div className={css.series}>
              <div aria-label="组合顺序">
                {routineSet.map((t, i) => (
                  <span key={i} data-current={i === (showStep ?? (count ?? 0) % routineSet.length)}>
                    {actionWords[t]}
                  </span>
                ))}
              </div>
              <button
                className="secondary"
                disabled={previewing || (training && !active)}
                onClick={() => {
                  tracker.current = null
                  draw(undefined)
                  demoStep(0)
                }}
              >
                重看示范
              </button>
            </div>
          )}
          {training && speedOptions}
          {camera && gestureControl}
          {camera && hands && (
            <small>
              {running && '双臂交叉暂停。'}双手在头顶合拢呼出杉团。静止手势保持约 1.4
              秒确认，放下可取消。
            </small>
          )}
          {!training && (
            <div className={css.tools}>
              <button aria-haspopup="dialog" onClick={() => showDialog(picker.current)}>
                <ArrowLeftRight size={17} />
                换个动作
              </button>
              <button aria-haspopup="dialog" onClick={() => showDialog(settings.current)}>
                <SlidersHorizontal size={17} />
                训练设置
              </button>
            </div>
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
          !(camera && !hands) && (
            <button onClick={start} disabled={status === 'loading'}>
              <Play />
              开始训练
            </button>
          )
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
        <>
          <dialog ref={picker} aria-label="换个动作" className={css.modal}>
            <header>
              <h2>换个动作</h2>
              <button aria-label="关闭动作选择" onClick={() => picker.current?.close()}>
                <X />
              </button>
            </header>
            {groups.map((g) => (
              <section key={g}>
                <h3>{g}</h3>
                <div className={css.options}>
                  {routines
                    .filter((k) => lessons[k][1] === g)
                    .map((k) => (
                      <button key={k} aria-pressed={k === id} onClick={() => choose(k)}>
                        {lessons[k][0]}
                      </button>
                    ))}
                </div>
              </section>
            ))}
          </dialog>
          <dialog ref={settings} aria-label="训练设置" className={css.modal}>
            <header>
              <h2>训练设置</h2>
              <button aria-label="关闭训练设置" onClick={() => settings.current?.close()}>
                <X />
              </button>
            </header>
            {group === '趣味挑战' && id !== 'beat' && (
              <>
                <h3>游戏难度</h3>
                <div className={css.options} role="group" aria-label="游戏难度">
                  {levels.map((v) => (
                    <button
                      key={v}
                      aria-pressed={v === level}
                      onClick={() => {
                        setLevel(v)
                        demoStep(undefined)
                        tracker.current = null
                      }}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <small>
                  {id === 'copy'
                    ? '每组 ' + routineSet.length + ' 个动作，示范时不计次。'
                    : level === '轻松'
                      ? '单侧练习，目标靠近身体。'
                      : level === '标准'
                        ? '左右交替，回位后再继续。'
                        : id === 'fruit'
                          ? '随机方向，增加左右移动距离。'
                          : '随机方向，尝试不同高度。'}
                </small>
              </>
            )}
            {speedOptions && (
              <>
                <h3>节拍速度</h3>
                {speedOptions}
              </>
            )}
            <BeforeFeeling value={before} onChange={feel} />
            {id !== 'heel' && (
              <>
                {!camera && gestureControl}
                <small>
                  {hands
                    ? '开启相机后，双手分开举高开始，挥动右手换动作。'
                    : '开启相机后，稳定入镜 3 秒自动开始。'}
                </small>
              </>
            )}
            <button onClick={() => settings.current?.close()}>完成</button>
          </dialog>
        </>
      )}
    </div>
  )
}
