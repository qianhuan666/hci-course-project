import { readDraft, storeDraft, clearDraft } from '../../app/campusDraft'
import { countable } from '../../domain/campusTracker'
import { acceptSteps, followDemo, recordReps } from '../../domain/campusSession'
import { CheckIn, CourseAdvice, SkipList } from './Feedback'
import { Motion } from './Motion'
import { useState, useEffect } from 'react'
import { OptionsPanel, Choices } from './OptionsPanel'
import { Demonstration } from './Demonstration'
import { Camera } from './Camera'
import { useAudio } from './Audio'
import {
  coursePlan,
  defaults,
  finishRounds,
  movements,
  exercise,
  type Options,
} from '../../domain/campusCourses'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Wind,
  Trees,
  Footprints,
  Sunrise,
  Pause,
  Play,
  ChevronRight,
} from 'lucide-react'
import { useApp } from '../../app/state'
import { currentStudy, currentActivity } from '../../domain/selectors'
import { timerText } from '../../domain/time'
import {
  modules,
  duration,
  tick,
  change,
  totalMs,
  createRun,
  paths,
  type Module,
  type Run,
} from '../../domain/campusSession'
import { usePauseCameraForChat } from '../ai/Assistant'
import { Ongoing } from '../../ui/common'
import { Fullscreen } from '../../ui/Fullscreen'
import { Scene } from './Scene'
import css from './Grove.module.css'
import hud from './Immersive.module.css'
const icons = { stretch: Trees, breathe: Wind, wake: Sunrise, walk: Footprints }
const keys = Object.keys(modules) as Module[]
export default function Grove({ type }: { type: Module | 'explore' }) {
  const { state } = useApp()
  if (type !== 'explore') return <Practice type={type} />
  return (
    <div className={css.page} data-grove="">
      <Link to="/rest">
        <ArrowLeft size={18} /> 返回休息
      </Link>
      <h1>探索杉境</h1>
      <p>选一段适合此刻的校园时光</p>
      <Scene
        light={
          state.preferences.reducedMotion ||
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
        }
        spot={6}
      />
      <div className={css.grid}>
        {keys.map((key) => {
          const [title, desc, path] = modules[key],
            Icon = icons[key]
          return (
            <Link key={key} to={path} state={{ from: '/rest/grove' }}>
              <Icon />
              <span>
                <b>{key === 'stretch' ? '肩颈放松' : title}</b>
                <small>
                  {key === 'stretch' ? '杉境舒展 · ' : ''}
                  {desc}
                </small>
              </span>
              <ChevronRight />
            </Link>
          )
        })}
      </div>
    </div>
  )
}
export function Practice({
  type,
  onReturn,
}: {
  type: Module
  onReturn?: (completed: boolean) => void
}) {
  const { services, state, place, send } = useApp()
  const { clock } = services
  const location = useLocation(),
    navigate = useNavigate()
  const [draft, discard] = useState(() => readDraft(type, clock.now()))
  const [run, set] = useState<Run>()
  const [saving, save] = useState(false)
  const [light, toggle] = useState(
    () =>
      state.preferences.reducedMotion ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const study = currentStudy(state)
  const back =
    (location.state?.from === location.pathname ? undefined : location.state?.from) ??
    (type === 'walk'
      ? '/move'
      : type === 'breathe'
        ? '/rest'
        : study
          ? '/study/' + study.id
          : '/study')
  const title = modules[type][0]
  function leave(completed = false) {
    forget()
    if (onReturn) onReturn(completed)
    else navigate(back, { replace: true })
  }
  const [o, options] = useState<Options>(() => ({
    ...defaults(type, new URLSearchParams(location.search)),
    excluded:
      type === 'stretch'
        ? state.activities.find((a) => a.campusSession?.module === 'stretch')?.campusSession
            ?.excluded
        : undefined,
  }))
  const [before, pre] = useState<string>()
  const [after, post] = useState<string>()
  const [suggest, show] = useState(true)
  const [speak, talk] = useState(false)
  const [halt, stop] = useState(false)
  const canSense =
    window.isSecureContext && 'DeviceMotionEvent' in window && navigator.maxTouchPoints > 0
  const patch = (v: Partial<Options>) => options((old) => ({ ...old, ...v }))
  const [mode, choose] = useState<'图形' | '文字' | '仅听引导'>('图形')
  const [wind, setWind] = useState(false)
  const [tryAt, trial] = useState<number>()
  const [preview, previewStep] = useState(0)
  const [camera, enable] = useState(false)
  const [notice, note] = useState('')
  const [hint, guide] = useState('')
  const [idle, since] = useState<number>()
  const [now, updateClock] = useState(() => clock.now())
  const breath = type === 'breathe',
    walk = type === 'walk',
    wake = type === 'wake'
  const route = paths.find((r) => r.id === o.route) ?? paths[0]!
  const quick = type === 'stretch' && o.course === 'quick'
  const plan = coursePlan(type, o)
  const previewActions =
    !run && !walk && !breath ? (
      <div className={css.choices}>
        {plan.map((s, i) => (
          <button
            className="secondary"
            key={i}
            aria-pressed={i === preview}
            onClick={() => previewStep(i)}
          >
            {s.name}
          </button>
        ))}
      </div>
    ) : null
  const active = run?.status === 'playing',
    review = run?.status === 'review'
  const saved =
    run && state.activities.find((a) => a.campusSession?.sessionId === run.data.sessionId)
  const p = run?.data.segments[run.index] ?? plan[preview] ?? plan[0]!
  const tracked = !!run?.tracking
  const pose = tracked && (!walk || p.source === 'pose') && countable.includes(p.move ?? 17)
  const sensor = tracked && walk && p.source === 'sensor'
  const cycle = run ? p.sec : o.cycle
  const inhale = !!cycle && (run ? p.ms : now - (tryAt ?? now)) < (cycle - 1) * 500
  const instruction = pose
    ? hint
    : sensor
      ? '请将手机放稳在衣袋中，原地踏步。'
      : breath
        ? !o.cycle
          ? '按自己的节奏自然呼吸'
          : inhale
            ? '吸气'
            : '呼气'
        : p.move !== undefined
          ? movements[p.move]![1]
          : run?.tour
            ? '自动游览，不计运动。'
            : camera
              ? hint
              : '按自己的节奏原地走，画面跟随时间前进。'
  const sound = useAudio(
    (active || tryAt !== undefined) && (mode === '仅听引导' || speak) ? instruction : '',
    wind && (active || tryAt !== undefined),
  )
  const total = run ? duration(run) : plan.reduce((n, p) => n + p.sec, 0)
  const elapsed = run ? Math.floor(totalMs(run) / 1000) : 0
  const progress =
    run?.data.progress ?? (p.target ? (p.count ?? 0) / p.target : p.ms / (p.sec * 1000))
  function forget() {
    discard(undefined)
    clearDraft()
  }
  function start(tour = false, source: 'timer' | 'pose' | 'sensor' = 'timer') {
    forget()
    trial(undefined)
    note('')
    since(undefined)
    if (!tour && study && state.runtime.activeRef?.kind === 'study')
      send({ type: 'pauseStudy', studyId: study.id })
    const id = services.newId()
    const data = {
      version: 1 as const,
      sessionId: id,
      module: type,
      title,
      courseId: type === 'stretch' ? o.course : type,
      before,
      excluded: o.excluded,
      destination: walk && !!o.destination && !tour && source !== 'timer',
      sources: [source],
      segments:
        walk && o.destination && (tour || source === 'timer') ? [{ ...plan[0]!, sec: 180 }] : plan,
      seated: o.seated,
      cycle: breath ? o.cycle : undefined,
      route: walk ? route.id : undefined,
    }
    if (quick && source === 'pose') {
      for (const segment of data.segments)
        if (countable.includes(segment.move ?? 0)) segment.target = 3
    }
    const run = createRun(data, clock.now(), study?.id, tour)
    if (source !== 'timer') {
      run.tracking = true
      if (walk) {
        run.since = null
        run.sinceStep = clock.now()
        run.data.progress = 0
        run.data.segments[0]!.source = source
        run.data.segments[0]!.count = 0
      } else if (!wake && countable.includes(plan[0]!.move!)) run.since = null
      enable(source === 'pose')
      guide(walk ? '请让双腿和双脚入镜' : '请让上半身和双手入镜')
      since(clock.now())
    }
    set(run)
  }
  function update(action: Parameters<typeof change>[2]) {
    if (action === 'resume') {
      stop(false)
      note('')
    }
    if (action !== 'skip') enable(false)
    if (action === 'resume' && tracked) {
      enable(!sensor)
      note('')
      stop(false)
      since(clock.now())
      guide('请重新入镜')
      set(
        (r) =>
          r && {
            ...r,
            status: 'playing',
            sinceStep: clock.now(),
            marker: halt || r.marker,
            since: walk || (!wake && pose) ? null : clock.now(),
          },
      )
      return
    }
    set((r) => {
      if (!r) return r
      const next = change(r, clock.now(), action)
      if (action === 'resume' && halt) next.marker = true
      if (next.status === 'review') return finishRounds(next)
      return next
    })
  }
  function step(count: number, ready: boolean, text: string) {
    guide(text)
    const at = clock.now()
    if (ready && count) since(at)
    if (walk) {
      if (ready && count) set((r) => r && acceptSteps(r, at, count))
      return
    }
    set((r) => {
      if (!r || r.status !== 'playing' || r.index !== run?.index || !r.tracking) return r
      if (!ready) return wake || r.since === null ? r : { ...r, since: null }
      return recordReps(r, at, count)
    })
  }
  useEffect(() => {
    if (!tracked || walk || !active) return
    guide('请回到起始姿态')
    if (!wake && pose) set((r) => (r && r.index === run?.index ? { ...r, since: null } : r))
  }, [run?.index, tracked, walk, active, wake, pose])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [run?.status])
  useEffect(() => {
    if (!active && tryAt === undefined) return
    function pause() {
      enable(false)
      trial(undefined)
      set((r) => r && change(r, clock.now(), 'pause'))
    }
    const id = setInterval(() => {
      const at = clock.now()
      updateClock(at)
      if (tryAt !== undefined && at - tryAt >= (o.cycle || 7) * 1000) trial(undefined)
      if (active) set((r) => r && tick(r, at))
      if (walk && tracked && idle !== undefined && at - idle > 30000) {
        pause()
        note('已暂停并释放相机，点击继续可重新取景。')
      }
    }, 160)
    function visibility() {
      if (document.hidden) pause()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', pause)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', pause)
    }
  }, [clock, active, tryAt, o.cycle, tracked, walk, idle])
  useEffect(() => {
    if (saved) {
      clearDraft()
      return
    }
    if (!run || run.tour) return
    storeDraft(run, o, clock.now())
  }, [run, o, saved, clock])
  const practicing = !!run && !review
  useEffect(() => {
    if (!practicing) return
    function backPress(event: Event) {
      event.preventDefault()
      enable(false)
      set((r) => r && change(r, clock.now(), 'pause'))
      note('已暂停。可以继续、结束核对，或放弃本次练习。')
    }
    document.addEventListener('pauseCampusPractice', backPress)
    return () => document.removeEventListener('pauseCampusPractice', backPress)
  }, [practicing, clock])
  usePauseCameraForChat(() => {
    if (active) update('pause')
    trial(undefined)
    return camera
  })
  if (currentActivity(state)) return <Ongoing />
  const immersive = !breath && !review
  const actors = (
    <>
      {' '}
      {active && sensor && (
        <Motion
          step={step}
          fail={() => {
            update('pause')
            note('没有可用的手机信号，请切换相机或仅计时。')
          }}
        />
      )}
      {active && camera && pose && (
        <Camera
          sequence={run?.index ?? 0}
          move={p.move ?? 17}
          step={step}
          fail={(reason) => {
            update('pause')
            const cause = reason === 'denied' && !walk ? '未获得摄像头权限' : '相机不可用'
            note(cause + '，可切换为' + (walk ? '仅计时' : '示范计时') + '，或点击继续重试。')
          }}
        />
      )}
      {(active || tryAt !== undefined) && breath && mode === '图形' && (
        <div
          className={css.orb}
          data-expand={inhale && !!o.cycle}
          style={{ transitionDuration: (inhale ? (cycle - 1) / 2 : (cycle + 1) / 2) + 's' }}
        >
          {o.cycle ? instruction : '自然呼吸'}
        </div>
      )}
      {active && !light && !walk && p.count !== null && p.count > 0 && (
        <div aria-hidden key={p.name + p.count} className={css.response} data-spot={p.spot}>
          {Array.from({ length: 5 }, (_, i) => (
            <i key={i}>{['✦', '❄', '◯', '✧', '✦'][p.spot]}</i>
          ))}
        </div>
      )}
      {active && p.count !== null && !walk && (
        <div className={css.feedback} key={p.count}>
          {['✦ 灯火', '❄ 落雪', '◎ 湖光', '✧ 星图', '✦ 窗灯'][p.spot]} · {p.count}{' '}
          {p.target ? '次' : '组'}
        </div>
      )}
      {p.move !== undefined && p.move > 0 && (
        <Demonstration
          key={p.name}
          id={p.move}
          seated={run?.data.seated ?? o.seated}
          still={light || run?.status === 'paused'}
        />
      )}
    </>
  )
  const launch = (
    <div className={css.start}>
      {walk ? (
        <button onClick={() => start(false, 'pose')}>开启相机踏步</button>
      ) : (
        !breath &&
        plan.some((s) => countable.includes(s.move ?? 0)) && (
          <button disabled={before === '不适'} onClick={() => start(false, 'pose')}>
            开启相机跟练
          </button>
        )
      )}
      {(!walk || !o.destination) && (
        <button
          disabled={before === '不适'}
          className={
            (!breath && !walk && plan.some((s) => countable.includes(s.move ?? 0))) || walk
              ? 'secondary'
              : ''
          }
          onClick={() => start()}
        >
          <Play size={18} />
          {walk ? '仅计时健走' : '开始引导'}
        </button>
      )}
    </div>
  )
  const sources = (
    <details>
      <summary>场景与数据来源</summary>雪落南理 · Dragon7，基于
      Three.js。校园为近似表现，仅供虚拟游览。地图数据 ©{' '}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        OpenStreetMap 贡献者
      </a>
      （ODbL 1.0）。
      <a href="./campus-snow.html" download="雪落南理-场景数据.html">
        下载含数据与许可的场景源码
      </a>
    </details>
  )
  const scene = (
    <Scene
      light={light}
      pulse={walk ? 0 : (p.count ?? 0)}
      breathing={breath && active && !!o.cycle ? (inhale ? 1 : 2) : 0}
      route={walk ? route.index : -1}
      preview={!run}
      calm={breath}
      position={progress}
      spot={[6, 2, 4, 3, 11][p.spot] ?? 6}
      paused={!!run && !active}
      night={p.spot === 4 || o.course === 'bed'}
    >
      {breath && actors}
    </Scene>
  )
  return (
    <div
      className={immersive ? [css.page, css.space, hud.space].join(' ') : css.page}
      data-grove=""
      data-focus={immersive || (run && !review) ? '' : undefined}
      data-setup={!run || undefined}
      data-immersive={immersive ? type : undefined}
    >
      <div className={immersive ? hud.bar : css.bar}>
        {run && !review ? (
          <button className="secondary" onClick={() => update('finish')}>
            <ArrowLeft size={18} />
            退出练习
          </button>
        ) : onReturn ? (
          <button className="secondary" onClick={() => leave()}>
            返回放松流程
          </button>
        ) : (
          <Link to={back}>
            <ArrowLeft size={18} />{' '}
            {type === 'stretch' && back.startsWith('/study') ? '返回学习' : '返回'}
          </Link>
        )}
        <span>{type === 'stretch' ? '肩颈放松' : title}</span>
        <div>
          <button className="secondary" onClick={() => toggle(!light)}>
            {light ? '启用雪景' : '轻量静景'}
          </button>
          <Fullscreen key={immersive ? 'practice' : 'page'} autoEnter={immersive && !!run} />
        </div>
      </div>
      {run && review ? (
        <section className={css.card}>
          <h1>{run.tour ? '游览结束' : saved ? '已保存' : '本次练习'}</h1>
          <strong>{timerText(elapsed)}</strong>
          {type === 'stretch' && (
            <small>
              {run.data.seated ? '坐姿' : '站姿'} · {quick ? '快速放松' : title}
            </small>
          )}
          <p>
            {run.tour
              ? '自动游览不计入运动记录。'
              : run.data.segments.filter((s) => s.result === 'done').length +
                ' / ' +
                run.data.segments.length +
                ' 段完成'}
          </p>
          {!run.tour && (
            <>
              <small>
                {breath
                  ? '记录引导时间，不代表实际呼吸次数。'
                  : walk
                    ? '原地活动 · 虚拟路线不计现实里程'
                    : run.data.segments
                        .filter((s) => s.result === 'done')
                        .map((s) => s.name)
                        .join(' · ')}
              </small>
              {elapsed === 0 && <span>还没有有效的练习时长。</span>}
            </>
          )}
          {saved && !onReturn && <Link to="/today/report?from=grove">查看健康成长报告</Link>}
          {saved && study && !onReturn && (
            <button
              onClick={() => {
                send({ type: 'resumeStudy', studyId: study.id })
                navigate('/study/' + study.id, { replace: true })
              }}
            >
              继续学习
            </button>
          )}
          {!run.tour && (
            <>
              <p>
                {run.data.segments
                  .filter((s) => s.count !== null)
                  .map((s) => s.name + ' ' + s.count + (walk ? ' 步' : quick ? ' 次' : ' 组'))
                  .join(' · ')}
              </p>
              {!saved && elapsed > 0 && <CheckIn type={type} answer={after} change={post} />}
            </>
          )}
          {!saved && !run.tour && elapsed > 0 && (
            <button
              onClick={() => {
                save(true)
                send({
                  type: 'confirmCampus',
                  run: { ...run, data: { ...run.data, after } },
                  place,
                })
              }}
            >
              保存记录
            </button>
          )}
          {saving && !saved && <p role="alert">未保存，请核对练习时长或其他活动。</p>}
          <button
            className="secondary"
            onClick={() => {
              leave(!!saved)
            }}
          >
            {onReturn && saved ? '返回放松流程' : saved || run.tour ? '返回' : '放弃记录'}
          </button>
        </section>
      ) : (
        <div className={css.layout}>
          {scene}
          {immersive && <div className={css.performers}>{actors}</div>}
          <div
            className={immersive ? (run ? css.running : css.setup + ' ' + hud.glass) : css.card}
            data-stretch-setup={type === 'stretch' && !run ? '' : undefined}
          >
            {!run ? (
              <>
                {type !== 'stretch' && <small>南京理工大学 · 冬日校园</small>}
                <h1>{title}</h1>
                <p>
                  {quick
                    ? plan.some((s) => countable.includes(s.move ?? 0))
                      ? '每段相机跟练 3 次，或跟示范 20 秒。'
                      : '跟随示范，每段 20 秒。'
                    : modules[type][1]}
                </p>
                {draft &&
                  draft.run.studyId === study?.id &&
                  !state.activities.some(
                    (a) => a.campusSession?.sessionId === draft.run.data.sessionId,
                  ) && (
                    <div className={css.advice}>
                      <p>上次练习已暂停 · {timerText(totalMs(draft.run) / 1000)}</p>
                      <div className={css.actions}>
                        <button
                          onClick={() => {
                            set(draft.run)
                            options(draft.options)
                            pre(draft.run.data.before)
                            discard(undefined)
                          }}
                        >
                          恢复进度
                        </button>
                        <button className="secondary" onClick={forget}>
                          清除草稿
                        </button>
                      </div>
                    </div>
                  )}
                <OptionsPanel
                  type={type}
                  o={o}
                  patch={(opt) => {
                    previewStep(0)
                    patch(opt)
                    trial(undefined)
                  }}
                />
                {!walk && !breath && (
                  <>
                    {quick ? (
                      previewActions
                    ) : (
                      <details>
                        <summary>
                          {plan.length} 段 · 约 {total / 60} 分钟 · 查看动作
                        </summary>
                        {previewActions}
                      </details>
                    )}
                    <p>
                      {!quick && p.name + ' · '}
                      {instruction}
                      {type === 'stretch' && (
                        <small>
                          {' '}
                          {countable.includes(p.move ?? 0)
                            ? quick
                              ? null
                              : '支持相机计组'
                            : '仅示范'}
                        </small>
                      )}
                    </p>
                  </>
                )}
                {suggest && type === 'stretch' && (
                  <CourseAdvice
                    selected={o.course}
                    pick={(course) => {
                      patch({ course })
                      previewStep(0)
                      show(false)
                    }}
                    hide={() => show(false)}
                  />
                )}
                {breath && (
                  <>
                    <Choices
                      label="引导方式"
                      value={mode}
                      change={choose}
                      items={(
                        [
                          '图形',
                          '文字',
                          ...(sound.voice && !sound.quiet ? ['仅听引导'] : []),
                        ] as (typeof mode)[]
                      ).map((m) => [m, m])}
                    />
                    <small>
                      {sound.quiet
                        ? '安静场景，使用静音引导。'
                        : !sound.voice
                          ? '未检测到本机中文语音，可使用图形或文字。'
                          : '使用本机中文语音。'}
                      {sound.issue}
                    </small>
                    <div className={css.actions}>
                      <button
                        className="secondary"
                        onClick={() => {
                          const at = clock.now()
                          updateClock(at)
                          trial(tryAt === undefined ? at : undefined)
                        }}
                      >
                        {tryAt === undefined ? '试播一轮' : instruction + ' · 停止试播'}
                      </button>
                      {!sound.playing && !sound.quiet && (
                        <button
                          className="secondary"
                          aria-pressed={wind}
                          onClick={() => setWind(!wind)}
                        >
                          风声{wind ? '开' : '关'}
                        </button>
                      )}
                    </div>
                    <p>
                      {o.cycle ? plan.length + ' 轮引导 · ' : '自然节奏 · '}
                      {timerText(total)}，不测量实际呼吸。
                    </p>
                  </>
                )}
                {type === 'stretch' && (
                  <>
                    <SkipList
                      excluded={o.excluded ?? []}
                      update={(excluded) => patch({ excluded })}
                    />
                    <details>
                      <summary>练习前的紧绷感 · {before ?? '选填'}</summary>
                      <CheckIn type={type} before answer={before} change={pre} />
                    </details>
                    {study && <small>练习期间暂停学习计时，保存后计入学习间歇。</small>}
                  </>
                )}
                {!breath && !walk && plan.some((s) => countable.includes(s.move ?? 0)) && (
                  <>
                    <small>
                      可选相机辅助，仅本机识别。请让{wake && !o.seated ? '全身' : '头肩、手臂'}
                      入镜。{!quick && '仅示范的段落不计组。'}
                    </small>
                  </>
                )}
                {walk && (
                  <>
                    <p>
                      {route.name} · 虚拟路线 {route.length} m
                    </p>
                    <small>
                      原地活动，先清理周边空间。开启相机后请让双腿和脚踝入镜，识别仅在本机进行，稳定后自动倒数。每步推动一格虚拟进度。
                    </small>

                    {canSense && (
                      <button className="secondary" onClick={() => start(false, 'sensor')}>
                        手机传感器计步
                      </button>
                    )}
                  </>
                )}
                {breath && launch}
                {walk && (
                  <button className="secondary" onClick={() => start(true)}>
                    自动游览 · 不记录运动
                  </button>
                )}
                <small>按舒适节奏进行，感到不适请停止。</small>
                {immersive && sources}
              </>
            ) : (
              <>
                <div className={immersive ? css.stats + ' ' + hud.glass : css.pass}>
                  <small>
                    {run.tour
                      ? '仅游览'
                      : run.index +
                        1 +
                        ' / ' +
                        run.data.segments.length +
                        (breath && o.cycle ? ' 轮' : ' 段')}
                  </small>
                  <h1>{breath && active ? instruction : p.name}</h1>
                  <strong>
                    {p.target
                      ? (p.count ?? 0) + ' / ' + p.target + ' 次'
                      : timerText(
                          run.data.destination
                            ? elapsed
                            : breath
                              ? total - elapsed
                              : Math.ceil(p.sec - p.ms / 1000),
                        )}
                  </strong>
                  <progress value={breath ? elapsed : progress} max={breath ? total : 1} />
                </div>
                <div className={immersive ? css.caption + ' ' + hud.glass : css.pass}>
                  {walk && (
                    <>
                      <p>
                        {p.count !== null ? p.count + ' 步 · ' : ''}虚拟进度{' '}
                        {Math.round(progress * 100)}%
                      </p>
                      <div className={css.choices}>
                        {tracked && canSense && (
                          <button
                            className="secondary"
                            onClick={() => {
                              const source = sensor ? 'pose' : 'sensor'
                              enable(source === 'pose' && active)
                              since(clock.now())
                              note('')
                              guide('请重新入镜')
                              set({
                                ...run,
                                since: null,
                                sinceStep: clock.now(),
                                data: {
                                  ...run.data,
                                  sources: [
                                    ...new Set([...(run.data.sources ?? []), source] as const),
                                  ],
                                  segments: [{ ...p, source }],
                                },
                              })
                            }}
                          >
                            {sensor ? '切换相机' : '换手机计步'}
                          </button>
                        )}
                        {tracked && (
                          <button
                            className="secondary"
                            onClick={() => {
                              enable(false)
                              note('识别已关闭，后续只计时。')
                              set({
                                ...run,
                                tracking: false,
                                since: active ? clock.now() : null,
                                data: {
                                  ...run.data,
                                  destination: false,
                                  progress: undefined,
                                  segments: [
                                    {
                                      ...p,
                                      sec: run.data.destination
                                        ? Math.ceil(p.ms / 1000) + 180
                                        : p.sec,
                                      ...(!p.count ? { source: 'timer', count: null } : {}),
                                    },
                                  ],
                                },
                              })
                            }}
                          >
                            关闭相机 · 仅计时
                          </button>
                        )}
                      </div>
                    </>
                  )}
                  {walk && active && !run.tour && progress >= 0.45 && !run.marker && (
                    <button
                      className="secondary"
                      onClick={() => {
                        update('pause')
                        stop(true)
                      }}
                    >
                      在{route.stop}停下舒展
                    </button>
                  )}
                  {halt && !active && <p>已暂停计时。轻轻耸肩再放松，准备好再继续。</p>}
                  {!walk && !breath && (
                    <div className={css.choices}>
                      {!sound.quiet && sound.voice && (
                        <button
                          className="secondary"
                          aria-pressed={speak}
                          onClick={() => talk(!speak)}
                        >
                          杉团语音
                        </button>
                      )}
                      {tracked && (
                        <button
                          className="secondary"
                          onClick={() => {
                            enable(false)
                            note('已切换为示范计时')
                            set(followDemo(run, clock.now()))
                          }}
                        >
                          关闭相机 · 跟示范
                        </button>
                      )}
                    </div>
                  )}
                  {wake && (
                    <>
                      <small>
                        整套剩余{' '}
                        {timerText(
                          run.data.segments.reduce(
                            (n, s) =>
                              s.result === 'pending' ? n + Math.ceil(s.sec - s.ms / 1000) : n,
                            0,
                          ),
                        )}{' '}
                        · {run.data.seated ? '坐姿' : '站姿'}
                      </small>
                      <button
                        className="secondary"
                        onClick={() => {
                          const next = structuredClone(run)
                          next.data.seated = !next.data.seated
                          const list = coursePlan(type, { ...o, seated: next.data.seated })
                          next.data.segments = next.data.segments.map((s, i) =>
                            i < next.index
                              ? s
                              : {
                                  ...exercise(list[i]!.move!, s.sec, s.spot, {
                                    ...o,
                                    seated: next.data.seated,
                                  }),
                                  ms: s.ms,
                                },
                          )
                          set(next)
                        }}
                      >
                        换成{run.data.seated ? '站姿' : '坐姿'}
                      </button>
                    </>
                  )}
                  {!breath && (
                    <p className={css.cue}>
                      {active
                        ? walk && tracked && idle && now - idle > 4000 && p.count
                          ? '已停下，继续踏步即可前进。'
                          : instruction
                        : '练习已暂停'}
                    </p>
                  )}
                  {breath && active && (
                    <div className={css.choices}>
                      {o.cycle > 0 && (
                        <button
                          className="secondary"
                          onClick={() => {
                            const next = finishRounds(change(run, clock.now(), 'finish'))
                            next.data.segments = next.data.segments.filter(
                              (s) => s.result === 'done',
                            )
                            next.index = next.data.segments.length
                            next.data.segments.push({
                              ...p,
                              name: '自然呼吸',
                              ms: 0,
                              sec: Math.max(1, total - Math.floor(totalMs(next) / 1000)),
                              result: 'pending',
                            })
                            next.data.cycle = 0
                            patch({ cycle: 0 })
                            next.status = 'playing'
                            next.since = clock.now()
                            set(next)
                          }}
                        >
                          自然节奏
                        </button>
                      )}
                      {mode === '仅听引导' && (
                        <button className="secondary" onClick={() => choose('文字')}>
                          关闭语音
                        </button>
                      )}
                      {wind && (
                        <button className="secondary" onClick={() => setWind(false)}>
                          关闭风声
                        </button>
                      )}
                    </div>
                  )}
                  {breath && o.cycle > 0 && run.index < run.data.segments.length - 1 && (
                    <Choices
                      label="下一轮节奏"
                      value={run.data.segments[run.index + 1]?.sec ?? p.sec}
                      items={[
                        [5, '吸 2 呼 3'],
                        [7, '吸 3 呼 4'],
                        [9, '吸 4 呼 5'],
                      ]}
                      change={(sec) => {
                        const next = structuredClone(run)
                        next.data.segments.slice(next.index + 1).forEach((s) => (s.sec = sec))
                        set(next)
                      }}
                    />
                  )}
                  {active && tracked && !walk && !pose && (
                    <small>本段为示范，已关闭相机，下个识别动作自动恢复。</small>
                  )}
                  {active && pose && p.move === 16 && (
                    <small>动作顺序 · Y ↗ → T ↔ → W → 放下双臂</small>
                  )}
                  {notice && <small role="status">{notice}</small>}
                  {!active && (
                    <button
                      className="secondary"
                      onClick={() => {
                        leave(!!saved)
                      }}
                    >
                      放弃本次练习
                    </button>
                  )}
                  {!breath && run.data.segments[run.index + 1] && (
                    <small>下一步 · {run.data.segments[run.index + 1]!.name}</small>
                  )}
                </div>
                <div className={immersive ? hud.dock : css.actions}>
                  <button onClick={() => update(active ? 'pause' : 'resume')}>
                    {active ? <Pause size={18} /> : <Play size={18} />}
                    {active ? '暂停' : '继续'}
                  </button>
                  {!breath && run.index < run.data.segments.length - 1 && (
                    <button className="secondary" onClick={() => update('skip')}>
                      跳过
                    </button>
                  )}
                  <button className="secondary" onClick={() => update('finish')}>
                    结束
                  </button>
                </div>
              </>
            )}
          </div>
          {immersive && !run && <div className={hud.dock}>{launch}</div>}
        </div>
      )}
      {!run && breath && sources}
    </div>
  )
}
