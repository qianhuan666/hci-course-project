import { useState, useEffect } from 'react'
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
  part,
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
      <Scene light={state.preferences.reducedMotion} spot={0} />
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
  const route = paths[0]!
  const plan =
    type === 'breathe'
      ? [part('跟随呼吸', 35, 2)]
      : type === 'walk'
        ? [part(route.name, 180, 2)]
        : type === 'wake'
          ? [
              part('双肩放松', 15, 0),
              part('交替上举', 20, 1),
              part('坐姿伸展', 15, 3),
              part('自然放松', 10, 4),
            ]
          : [
              part('耸肩放松', 15, 0),
              part('交替上举', 15, 1),
              part('扩胸', 15, 2),
              part('双臂上举', 15, 3),
            ]
  const active = run?.status === 'playing'
  const saved =
    run && state.activities.find((a) => a.campusSession?.sessionId === run.data.sessionId)
  const start = (tour = false) => {
    if (!tour && study && state.runtime.activeRef?.kind === 'study')
      send({ type: 'pauseStudy', studyId: study.id })
    set(
      createRun(
        {
          version: 1,
          sessionId: services.newId(),
          module: type,
          title,
          courseId: type,
          segments: plan,
          seated: type !== 'walk',
          cycle: type === 'breathe' ? 7 : undefined,
          route: type === 'walk' ? route.id : undefined,
        },
        clock.now(),
        study?.id,
        tour,
      ),
    )
  }
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [run?.status])
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => set((r) => r && tick(r, clock.now())), 200)
    const pause = () => set((r) => r && change(r, clock.now(), 'pause'))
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
  }, [clock, active])
  usePauseCameraForChat(() => {
    if (active) set((r) => r && change(r, clock.now(), 'pause'))
    return false
  })
  if (currentActivity(state)) return <Ongoing />
  const p = run?.data.segments[run.index] ?? plan[0]!
  const review = run?.status === 'review'
  const elapsed = run ? Math.floor(totalMs(run) / 1000) : 0
  const scene = (
    <Scene
      light={light}
      route={type === 'walk' ? route.index : -1}
      position={p.ms / (p.sec * 1000)}
      spot={p.spot}
      paused={!!run && !active}
    >
      {active && type === 'breathe' && (
        <div className={css.orb} data-expand={elapsed % 7 < 3}>
          {elapsed % 7 < 3 ? '吸气' : '呼气'}
        </div>
      )}
    </Scene>
  )
  function update(action: Parameters<typeof change>[2]) {
    set((r) => r && change(r, clock.now(), action))
  }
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
                <p>{plan.map((s) => s.name).join(' · ')}</p>
                <button onClick={() => start()}>
                  <Play size={18} />
                  {type === 'walk' ? '仅计时健走' : '开始引导'}
                </button>
                {type === 'walk' && (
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
                <h1>{p.name}</h1>
                <strong>{timerText(Math.ceil(p.sec - p.ms / 1000))}</strong>
                <progress value={p.ms} max={p.sec * 1000} />
                <p>{active ? '跟着自己的节奏来' : '练习已暂停'}</p>
                <div className={css.actions}>
                  <button onClick={() => update(active ? 'pause' : 'resume')}>
                    {active ? <Pause size={18} /> : <Play size={18} />}
                    {active ? '暂停' : '继续'}
                  </button>
                  {run.index < run.data.segments.length - 1 && (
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
