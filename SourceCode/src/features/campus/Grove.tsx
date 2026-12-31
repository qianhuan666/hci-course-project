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
const icons = { stretch: Trees, breathe: Wind, wake: Sunrise, walk: Footprints }
const keys = Object.keys(modules) as Module[]
export default function Grove({ type }: { type: Module | 'explore' }) {
  const { state } = useApp()
  if (type !== 'explore') return <Practice type={type} />
  return (
    <div className={css.page}>
      <Link to="/rest">
        <ArrowLeft size={18} /> 返回休息
      </Link>
      <h1>探索杉境</h1>
      <p>选一段适合此刻的校园时光</p>
      <Scene light={state.preferences.reducedMotion} spot={6} />
      <div className={css.grid}>
        {keys.map((key) => {
          const [title, desc, path] = modules[key],
            Icon = icons[key]
          return (
            <Link key={key} to={path} state={{ from: '/rest/grove' }}>
              <Icon />
              <span>
                <b>{title}</b>
                <small>{desc}</small>
              </span>
              <ChevronRight />
            </Link>
          )
        })}
      </div>
    </div>
  )
}
function Practice({ type }: { type: Module }) {
  const { services, state, place, send } = useApp()
  const { clock } = services
  const location = useLocation(),
    navigate = useNavigate()
  const [run, set] = useState<Run>()
  const [saving, save] = useState(false)
  const [light, toggle] = useState(
    () =>
      state.preferences.reducedMotion ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const study = currentStudy(state)
  const back =
    location.state?.from ??
    (type === 'walk'
      ? '/move'
      : type === 'breathe'
        ? '/rest'
        : study
          ? '/study/' + study.id
          : '/study')
  const title = modules[type][0]
  const [o, options] = useState(() => defaults(type, new URLSearchParams(location.search)))
  const patch = (v: Partial<Options>) => options((old) => ({ ...old, ...v }))
  const [mode, choose] = useState<'图形' | '文字' | '仅听引导'>('图形')
  const [wind, setWind] = useState(false)
  const [tryAt, trial] = useState<number>()
  const [preview, previewStep] = useState(0)
  const [camera, enable] = useState(false)
  const [notice, note] = useState('')
  const [stationary, freeze] = useState(false)
  const [hint, guide] = useState('')
  const [idle, since] = useState<number>()
  const [now, updateClock] = useState(() => clock.now())
  const breath = type === 'breathe',
    walk = type === 'walk',
    wake = type === 'wake'
  const route = paths.find((r) => r.id === o.route) ?? paths[0]!
  const plan = coursePlan(type, o)
  const active = run?.status === 'playing',
    review = run?.status === 'review'
  const saved =
    run && state.activities.find((a) => a.campusSession?.sessionId === run.data.sessionId)
  const p = run?.data.segments[run.index] ?? plan[preview] ?? plan[0]!
  const cycle = run ? p.sec : o.cycle
  const inhale = !!cycle && (run ? p.ms : now - (tryAt ?? now)) < (cycle - 1) * 500
  const instruction = breath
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
    (active || tryAt !== undefined) && mode === '仅听引导' ? instruction : '',
    wind && (active || tryAt !== undefined),
  )
  const total = run ? duration(run) : plan.reduce((n, p) => n + p.sec, 0)
  const elapsed = run ? Math.floor(totalMs(run) / 1000) : 0
  const progress = run?.data.progress ?? p.ms / (p.sec * 1000)
  function start(tour = false, source: 'timer' | 'pose' = 'timer') {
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
      segments: plan,
      seated: o.seated,
      cycle: breath ? o.cycle : undefined,
      route: walk ? route.id : undefined,
    }
    const run = createRun(data, clock.now(), study?.id, tour)
    if (source === 'pose') {
      run.since = null
      run.data.progress = 0
      run.data.segments[0]!.source = 'pose'
      run.data.segments[0]!.count = 0
      enable(true)
      guide('请让双腿和双脚入镜')
      since(clock.now())
    }
    set(run)
  }
  function update(action: Parameters<typeof change>[2]) {
    if (action !== 'skip') enable(false)
    if (action === 'resume' && p.source === 'pose') {
      enable(true)
      since(clock.now())
      guide('请重新入镜')
      set((r) => r && { ...r, status: 'playing', since: null })
      return
    }
    set((r) => {
      if (!r) return r
      const next = change(r, clock.now(), action)
      if (next.status === 'review') return finishRounds(next)
      return next
    })
  }
  function step(count: number, ready: boolean, text: string) {
    guide(text)
    if (!ready || !count) return
    const at = clock.now()
    since(at)
    set((r) => {
      if (!r || r.status !== 'playing') return r
      const last = r.spans.at(-1)?.end ?? at - 500
      const next = tick({ ...r, since: Math.max(last, at - 1200) }, at)
      const current = next.data.segments[0]!
      current.count = (current.count ?? 0) + count
      next.data.progress = Math.min(1, current.count / route.length)
      next.since = null
      return next
    })
  }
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
      if (camera && idle !== undefined && at - idle > 30000) {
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
  }, [clock, active, tryAt, o.cycle, camera, idle])
  usePauseCameraForChat(() => {
    if (active) update('pause')
    trial(undefined)
    return camera
  })
  if (currentActivity(state)) return <Ongoing />
  const scene = (
    <Scene
      light={light}
      route={walk && !stationary ? route.index : -1}
      position={progress}
      spot={[6, 2, 4, 3, 11][p.spot] ?? 6}
      paused={!!run && !active}
      night={p.spot === 4 || o.course === 'bed'}
    >
      {active && camera && (
        <Camera
          step={step}
          fail={() => {
            update('pause')
            note('相机不可用，可切换为仅计时，或点击继续重试。')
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
      {p.move !== undefined && p.move > 0 && (
        <Demonstration
          key={p.name}
          id={p.move}
          seated={run?.data.seated ?? o.seated}
          still={light || run?.status === 'paused'}
        />
      )}
    </Scene>
  )
  return (
    <div className={css.page} data-grove="" data-focus={run && !review ? '' : undefined}>
      <div className={css.bar}>
        {run && !review ? (
          <button className="secondary" onClick={() => update('finish')}>
            <ArrowLeft size={18} />
            退出练习
          </button>
        ) : (
          <Link to={back}>
            <ArrowLeft size={18} /> 返回
          </Link>
        )}
        <span>{title}</span>
        <div>
          <button className="secondary" onClick={() => toggle(!light)}>
            {light ? '启用雪景' : '轻量静景'}
          </button>
          <Fullscreen />
        </div>
      </div>
      {run && review ? (
        <section className={css.card}>
          <h1>{run.tour ? '游览结束' : saved ? '已保存' : '本次练习'}</h1>
          <strong>{timerText(elapsed)}</strong>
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
          {saved && <Link to="/today/report">查看健康成长报告</Link>}
          {saved && study && (
            <button
              onClick={() => {
                send({ type: 'resumeStudy', studyId: study.id })
                navigate('/study/' + study.id, { replace: true })
              }}
            >
              继续学习
            </button>
          )}
          {!saved && !run.tour && elapsed > 0 && (
            <button
              onClick={() => {
                save(true)
                send({ type: 'confirmCampus', run, place })
              }}
            >
              保存记录
            </button>
          )}
          {saving && !saved && <p role="alert">未保存，请核对练习时长或其他活动。</p>}
          <button className="secondary" onClick={() => navigate(back, { replace: true })}>
            {saved || run.tour ? '返回' : '放弃记录'}
          </button>
        </section>
      ) : (
        <div className={css.layout}>
          {scene}
          <div className={css.card}>
            {!run ? (
              <>
                <small>南京理工大学 · 冬日校园</small>
                <h1>{title}</h1>
                <p>{modules[type][1]}</p>
                <OptionsPanel
                  type={type}
                  o={o}
                  patch={(opt) => {
                    previewStep(0)
                    patch(opt)
                    trial(undefined)
                  }}
                />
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
                {!walk && !breath && (
                  <>
                    <details>
                      <summary>
                        {plan.length} 段 · 约 {total / 60} 分钟 · 查看动作
                      </summary>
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
                    </details>
                    <p>
                      {p.name} · {instruction}
                    </p>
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
                    <button onClick={() => start(false, 'pose')}>开启相机踏步</button>
                  </>
                )}
                <button className={walk ? 'secondary' : ''} onClick={() => start()}>
                  <Play size={18} />
                  {walk ? '仅计时健走' : '开始引导'}
                </button>
                {walk && (
                  <button className="secondary" onClick={() => start(true)}>
                    自动游览 · 不记录运动
                  </button>
                )}
                <small>按舒适节奏进行，感到不适请停止。</small>
              </>
            ) : (
              <>
                <small>
                  {run.tour ? '仅游览' : run.index + 1 + ' / ' + run.data.segments.length + ' 段'}
                </small>
                <h1>{breath && active ? instruction : p.name}</h1>
                <strong>
                  {timerText(breath ? total - elapsed : Math.ceil(p.sec - p.ms / 1000))}
                </strong>
                <progress
                  value={breath ? elapsed : walk ? progress : p.ms}
                  max={breath ? total : walk ? 1 : p.sec * 1000}
                />
                {walk && (
                  <>
                    <p>
                      {p.count !== null ? p.count + ' 步 · ' : ''}虚拟进度{' '}
                      {Math.round(progress * 100)}%
                    </p>
                    <div className={css.choices}>
                      <button
                        className="secondary"
                        aria-pressed={stationary}
                        onClick={() => freeze(!stationary)}
                      >
                        固定视角
                      </button>
                      {p.source === 'pose' && (
                        <button
                          className="secondary"
                          onClick={() => {
                            enable(false)
                            note('相机已关闭')
                            set({
                              ...run,
                              since: active ? clock.now() : null,
                              data: {
                                ...run.data,
                                segments: [{ ...p, source: 'timer', count: null }],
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
                  <p>
                    {active
                      ? camera && idle && now - idle > 4000 && p.count
                        ? '已停下，继续踏步即可前进。'
                        : instruction
                      : '练习已暂停'}
                  </p>
                )}
                {breath && o.cycle > 0 && (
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
                {notice && <small role="status">{notice}</small>}
                {!breath && run.data.segments[run.index + 1] && (
                  <small>下一步 · {run.data.segments[run.index + 1]!.name}</small>
                )}
                <div className={css.actions}>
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
        </div>
      )}
      {!run && (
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
      )}
    </div>
  )
}
