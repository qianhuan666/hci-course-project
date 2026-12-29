import { DailyCare } from '../features/ai/DailyCare'
import { AgentHome, AgentMe, MemoryPage } from '../features/ai/AgentHome'
import { Sparkles, UserRound } from 'lucide-react'
import { AssistantProvider, useAssistant } from '../features/ai/Assistant'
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
  MessageCircle,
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
const Weekly = lazy(() => import('../features/today/Weekly'))
const Usage = lazy(() => import('../features/study/Usage').then((m) => ({ default: m.Usage })))
const Stretch = lazy(() =>
  import('../features/study/Stretch').then((m) => ({ default: m.Stretch })),
)
const Review = lazy(() => import('../features/move/Review'))
const HealthCenter = lazy(() => import('../features/today/HealthCenter'))
const Schedule = lazy(() => import('../features/today/Schedule'))
const Mirror = lazy(() => import('../features/move/Mirror'))
const Mood = lazy(() => import('../features/today/Mood'))
const RoutesPage = lazy(() => import('../features/move/RoutesPage'))
const Reach = lazy(() => import('../features/move/Reach'))
const defaults = createServices()
type Entry = readonly [string, string, LucideIcon]
const today: Entry = ['/today', '今天', LayoutGrid]
const health: Entry = ['/health', '健康中心', HeartPulse]
const activities: Entry[] = [
  ['/study', '学习', BookOpen],
  ['/move', '运动', Footprints],
  ['/rest', '休息', Moon],
]
const desktopGroups: [string, Entry[]][] = [
  ['日常', [today, ['/today/schedule', '日程课表', CalendarDays]]],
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
const phoneEntries: Entry[] = [today, ...activities, ['/health', '健康', HeartPulse]]
const phoneQuery = window.matchMedia?.('(max-width: 900px)')
function listenWidth(update: () => void) {
  phoneQuery?.addEventListener('change', update)
  return () => phoneQuery?.removeEventListener('change', update)
}
function currentEntry(path: string, phone: boolean) {
  if (path === '/today/schedule') return phone ? '/today' : path
  if (path === '/today/mood' || path === '/today/trends') return phone ? '/health' : path
  if (path === '/today/habits' || path === '/today/weekly') return '/health'
  const section = path.split('/')[1]
  if (['nap', 'wind-down', 'sleep', 'break'].includes(section ?? '')) return '/rest'
  if (section === 'records') return '/today'
  return '/' + section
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
const managedEntries: Entry[] = [
  ['/today', '杉团', Sparkles],
  ['/today/schedule', '日程', CalendarDays],
  ['/agent/me', '我的', UserRound],
]
const managedGroups: [string, Entry[]][] = [['管家', managedEntries], ...desktopGroups.slice(1)]
function Home() {
  return useApp().state.agent?.mode === 'agent' ? <AgentHome /> : <Today />
}
function Navigation() {
  const managed = useApp().state.agent?.mode === 'agent'
  const { pathname } = useLocation()
  const { open } = useAssistant()
  const phone = useSyncExternalStore(listenWidth, () => phoneQuery?.matches ?? false)
  const section =
    pathname === '/agent/day'
      ? phone
        ? '/today'
        : '/today/schedule'
      : pathname.startsWith('/agent/')
        ? '/health'
        : currentEntry(pathname, phone)
  const active = !managed
    ? section
    : pathname === '/agent/day'
      ? '/today/schedule'
      : pathname === '/today/schedule'
        ? pathname
        : pathname.startsWith('/agent/') || (pathname === '/settings' && phone)
          ? '/agent/me'
          : phone
            ? section === '/health' || pathname.startsWith('/records/')
              ? '/agent/me'
              : '/today'
            : section
  useLayoutEffect(() => {
    if (pathname.startsWith('/agent/') || pathname === '/health' || pathname.startsWith('/today/'))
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
        (managed ? managedEntries : phoneEntries).map(item)
      ) : (
        <>
          {(managed ? managedGroups : desktopGroups).map(([name, links]) => (
            <div key={name} className={styles.group}>
              <small>{name}</small>
              {links.map(item)}
            </div>
          ))}
          <div className={styles.utilities}>
            <button
              onClick={() =>
                open({
                  mode: 'chat',
                  scene:
                    active === '/study'
                      ? 'study'
                      : active === '/move'
                        ? 'move'
                        : active === '/rest'
                          ? 'rest'
                          : 'today',
                })
              }
            >
              <MessageCircle size={21} aria-hidden="true" />
              AI 杉团
            </button>
            {item(['/settings', '设置', Settings])}
          </div>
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
                    <Route path="/today" element={<Home />} />
                    <Route path="/today/manual" element={<Today />} />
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
                    <Route path="/agent/me" element={<AgentMe />} />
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
                      path="/move/mirror"
                      element={
                        <Suspense fallback={<p role="status">正在打开分身…</p>}>
                          <Mirror />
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
                    <Route path="/rest/breathe" element={<Breathing />} />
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
                    <Route
                      path="/study/stretch"
                      element={
                        <Suspense fallback={<p role="status">正在打开示范…</p>}>
                          <Stretch />
                        </Suspense>
                      }
                    />
                    <Route path="/move" element={<Move />} />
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
