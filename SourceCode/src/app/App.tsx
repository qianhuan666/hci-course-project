import { DailyCare } from '../features/ai/DailyCare'
import { AgentHome, MemoryPage } from '../features/ai/AgentHome'
import { AssistantProvider } from '../features/ai/Assistant'
import { AndroidReminders } from './AndroidReminders'
import { useEffect, useLayoutEffect, useSyncExternalStore, lazy, Suspense } from 'react'
import { HashRouter, useLocation, Route, Routes, Navigate, Link } from 'react-router-dom'
import {
  BookOpen,
  Footprints,
  Moon,
  LayoutGrid,
  Settings,
  ShieldCheck,
  HeartPulse,
  CalendarDays,
  ChartNoAxesColumn,
  NotebookPen,
  type LucideIcon,
} from 'lucide-react'
import { RestNotice, NapPage } from '../features/rest/Nap'
import { SoundProvider, MiniPlayer } from '../features/rest/SoundPlayer'
import { SessionNotice } from '../ui/Session'
import { AppProvider, useApp } from './state'
import { createServices } from './services'
import { Today, Records, SettingsPage } from '../features/today'
import { UndoNotice } from '../features/today/Overview'
import { WorkoutSaved } from '../features/move/Workout'
import { Study } from '../features/study'
import { MoveSession } from '../features/move/MoveSession'
import { Move, ActivityPage } from '../features/move'
import { Breathing } from '../features/rest/Breathing'
import { Rhythm } from '../features/rest/Rhythm'
import { Trends } from '../features/today/Trends'
import { Rest, WindDown, Sleep } from '../features/rest'
import mark from '../ui/mark.svg'
import styles from './Shell.module.css'
import '../ui/base.css'

const DayBoard = lazy(() => import('../features/ai/DayBoard'))
const DailyReview = lazy(() =>
  import('../features/ai/DailyReview').then((m) => ({ default: m.DailyReview })),
)
const Portrait = lazy(() =>
  import('../features/ai/DailyReview').then((m) => ({ default: m.Portrait })),
)
const Relax = lazy(() => import('../features/rest/Relax'))
const Habits = lazy(() => import('../features/today/Habits'))
const Report = lazy(() => import('../features/today/Report'))
const Weekly = lazy(() => import('../features/today/Weekly'))
const Usage = lazy(() => import('../features/study/Usage').then((m) => ({ default: m.Usage })))
const Stretch = lazy(() =>
  import('../features/study/Stretch').then((m) => ({ default: m.Stretch })),
)
const Review = lazy(() => import('../features/move/Review'))
const HealthCenter = lazy(() => import('../features/today/HealthCenter'))
const Schedule = lazy(() => import('../features/today/Schedule'))
const Studio = lazy(() => import('../features/move/Studio'))
const Mirror = lazy(() => import('../features/move/Mirror'))
const Mood = lazy(() => import('../features/today/Mood'))
const RoutesPage = lazy(() => import('../features/move/RoutesPage'))
const Reach = lazy(() => import('../features/move/Reach'))
const defaults = createServices()
type Entry = readonly [string, string, LucideIcon | typeof ShantuanIcon]
function ShantuanIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 7C12 3 15 1 19 2c-1 4-3 5-7 5ZM12 7Q11 3 6 3q1 4 6 4ZM12 7C6 7 2 10 2 15s4 7 10 7q3 0 5-1l4 1-1-3q2-2 2-4c0-5-4-8-10-8Z" />
      <path d="M7 14v1m10-1v1m-7 1q2 2 4 0" />
    </svg>
  )
}
const shantuan: Entry = ['/agent', 'AI 杉团', ShantuanIcon]
const today: Entry = ['/today', '今天', LayoutGrid]
const health: Entry = ['/health', '健康中心', HeartPulse]
const activities: Entry[] = [
  ['/study', '学习', BookOpen],
  ['/move', '运动', Footprints],
  ['/rest', '休息', Moon],
]
const desktopGroups: [string, Entry[]][] = [
  ['日常', [shantuan, today, ['/today/schedule', '日程课表', CalendarDays]]],
  ['健康活动', activities],
  [
    '健康管理',
    [
      health,
      ['/today/trends', '数据趋势', ChartNoAxesColumn],
      ['/today/mood', '情绪日记', NotebookPen],
    ],
  ],
]
const phoneEntries: Entry[] = [shantuan, today, ...activities, ['/health', '健康', HeartPulse]]
const phoneQuery = window.matchMedia?.('(max-width: 900px)')
function listenWidth(update: () => void) {
  phoneQuery?.addEventListener('change', update)
  return () => phoneQuery?.removeEventListener('change', update)
}
function currentEntry(path: string, phone: boolean) {
  if (path === '/today/schedule') return phone ? '/today' : path
  if (path === '/today/mood' || path === '/today/trends') return phone ? '/health' : path
  if (path === '/today/report' || path === '/today/habits' || path === '/today/weekly')
    return '/health'
  const section = path.split('/')[1]
  if (['nap', 'wind-down', 'sleep', 'break'].includes(section ?? '')) return '/rest'
  if (section === 'records') return '/today'
  return '/' + section
}
const Grove = lazy(() => import('../features/campus/Grove'))
function GroveRoute({ type }: { type: 'stretch' | 'breathe' | 'wake' | 'walk' | 'explore' }) {
  const loc = useLocation()
  const params = new URLSearchParams(loc.search)
  return (
    <Suspense fallback={<p role="status">正在打开杉境…</p>}>
      {type === 'stretch' && !params.has('course') ? (
        <Stretch />
      ) : type === 'breathe' && params.get('scene') !== 'snow' ? (
        <Breathing />
      ) : (
        <Grove key={type + loc.search + loc.key} type={type} />
      )}
    </Suspense>
  )
}
function StudyVisibility() {
  const { send } = useApp()
  const { pathname } = useLocation()
  const studyPage = pathname === '/study' || /^\/study\/s-[^/]+$/.test(pathname)
  useEffect(() => {
    if (!studyPage) return
    const update = () => send({ type: 'studyView', visible: !document.hidden })
    const leave = () => send({ type: 'studyView', visible: false })
    update()
    document.addEventListener('visibilitychange', update)
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', update)
      leave()
    }
  }, [studyPage, send])
  return null
}
function Navigation() {
  const { pathname } = useLocation()
  const phone = useSyncExternalStore(listenWidth, () => phoneQuery?.matches ?? false)
  const active = pathname.startsWith('/agent/') ? '/agent' : currentEntry(pathname, phone)
  useLayoutEffect(() => {
    if (pathname.startsWith('/agent') || pathname === '/health' || pathname.startsWith('/today/'))
      window.scrollTo(0, 0)
  }, [pathname])
  const item = ([to, label, Icon]: Entry) => (
    <Link
      key={to}
      to={to}
      aria-current={active === to ? 'page' : undefined}
      onClick={() => window.scrollTo(0, 0)}
    >
      <Icon size={21} aria-hidden="true" />
      {label}
    </Link>
  )
  return (
    <nav aria-label="主导航">
      {phone ? (
        phoneEntries.map(item)
      ) : (
        <>
          {desktopGroups.map(([name, links]) => (
            <div key={name} className={styles.group}>
              <small>{name}</small>
              {links.map(item)}
            </div>
          ))}
          <div className={styles.utilities}>{item(['/settings', '设置', Settings])}</div>
        </>
      )}
    </nav>
  )
}

export default function App({ services = defaults }) {
  return (
    <AppProvider services={services}>
      <HashRouter>
        <AssistantProvider>
          <AndroidReminders>
            <SoundProvider>
              <StudyVisibility />
              <div className={styles.shell}>
                <aside className={styles.sidebar}>
                  <div className={styles.logo}>
                    <img src={mark} width="36" alt="" />
                    <Link to="/today">校园健康管家</Link>
                  </div>
                  <Navigation />
                  <div className={styles.local}>
                    <ShieldCheck size={17} /> 本机记录 · 按需分享
                  </div>
                </aside>
                <main className={styles.content}>
                  <Link className={styles.mobileSettings} to="/settings" aria-label="设置">
                    <Settings size={21} />
                  </Link>
                  <MiniPlayer />
                  <SessionNotice />
                  <DailyCare />
                  <Routes>
                    <Route path="/today" element={<Today />} />
                    <Route path="/today/manual" element={<Navigate to="/today" replace />} />
                    <Route path="/agent" element={<AgentHome />} />
                    <Route
                      path="/agent/day"
                      element={
                        <Suspense fallback={<p>正在打开规划…</p>}>
                          <DayBoard />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/agent/review"
                      element={
                        <Suspense fallback={<p>正在打开复盘…</p>}>
                          <DailyReview />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/agent/portrait"
                      element={
                        <Suspense fallback={<p>正在汇总记录…</p>}>
                          <Portrait />
                        </Suspense>
                      }
                    />
                    <Route path="/agent/me" element={<Navigate to="/settings" replace />} />
                    <Route path="/agent/memory" element={<MemoryPage />} />
                    <Route
                      path="/health"
                      element={
                        <Suspense fallback={<p role="status">正在打开健康中心…</p>}>
                          <HealthCenter />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/today/schedule"
                      element={
                        <Suspense fallback={<p role="status">正在打开日程…</p>}>
                          <Schedule />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/today/mood"
                      element={
                        <Suspense fallback={<p role="status">正在打开日历…</p>}>
                          <Mood />
                        </Suspense>
                      }
                    />
                    <Route path="/today/trends" element={<Trends />} />
                    <Route
                      path="/today/habits"
                      element={
                        <Suspense fallback={<p role="status">正在打开习惯…</p>}>
                          <Habits />
                        </Suspense>
                      }
                    />
                    <Route
                      path="/today/weekly"
                      element={
                        <Suspense fallback={<p role="status">正在打开回顾…</p>}>
                          <Weekly />
                        </Suspense>
                      }
                    />
                    <Route path="/rest/rhythm" element={<Rhythm />} />
                    <Route path="/rest/breathe" element={<GroveRoute type="breathe" />} />
                    <Route path="/records/:id" element={<Records />} />
                    <Route path="/move/records/:id" element={<Records />} />
                    <Route path="/rest/records/:id" element={<Records />} />
                    <Route path="/study/records/:id" element={<Records />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/study/:id?" element={<Study />} />
                    <Route
                      path="/study/usage"
                      element={
                        <Suspense fallback={<p role="status">正在打开回顾…</p>}>
                          <Usage />
                        </Suspense>
                      }
                    />
                    <Route element={<MoveSession />}>
                      <Route path="/study/stretch" element={<GroveRoute type="stretch" />} />
                      <Route path="/study/wake" element={<GroveRoute type="wake" />} />
                      <Route path="/move/walk-scene" element={<GroveRoute type="walk" />} />
                      <Route path="/rest/grove" element={<GroveRoute type="explore" />} />
                      <Route
                        path="/today/report"
                        element={
                          <Suspense fallback={<p role="status">正在打开报告…</p>}>
                            <Report />
                          </Suspense>
                        }
                      />

                      <Route
                        path="/move/mirror"
                        element={
                          <Suspense fallback={<p role="status">正在打开分身…</p>}>
                            <Mirror />
                          </Suspense>
                        }
                      />
                      <Route path="/move" element={<Move />} />
                      <Route
                        path="/move/studio"
                        element={
                          <Suspense fallback={<p>正在打开体感练习室…</p>}>
                            <Studio />
                          </Suspense>
                        }
                      />
                      <Route
                        path="/move/reach"
                        element={
                          <Suspense fallback={<p role="status">正在打开抬手触达…</p>}>
                            <Reach />
                          </Suspense>
                        }
                      />
                      <Route
                        path="/move/review"
                        element={
                          <Suspense fallback={<p role="status">正在打开回顾…</p>}>
                            <Review />
                          </Suspense>
                        }
                      />
                      <Route
                        path="/move/routes"
                        element={
                          <Suspense fallback={<p role="status">正在打开校园路线…</p>}>
                            <RoutesPage />
                          </Suspense>
                        }
                      />
                    </Route>
                    <Route path="/move/:id" element={<ActivityPage key="move" mode="move" />} />
                    <Route path="/break/:id" element={<ActivityPage key="break" mode="break" />} />
                    <Route path="/nap/:id" element={<NapPage />} />
                    <Route path="/rest" element={<Rest />} />
                    <Route
                      path="/rest/relax"
                      element={
                        <Suspense fallback={<p role="status">准备放松…</p>}>
                          <Relax />
                        </Suspense>
                      }
                    />
                    <Route path="/wind-down" element={<WindDown />} />
                    <Route path="/sleep" element={<Sleep />} />
                    <Route path="*" element={<Navigate to="/today" replace />} />
                  </Routes>
                  <UndoNotice />
                  <WorkoutSaved />
                  <RestNotice />
                </main>
              </div>
            </SoundProvider>
          </AndroidReminders>
        </AssistantProvider>
      </HashRouter>
    </AppProvider>
  )
}
