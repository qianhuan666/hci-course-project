import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useNavigate } from 'react-router-dom'
import { useApp } from './state'
import { prefersQuiet } from '../domain/selectors'
import { dayKey } from '../domain/time'
import {
  additionalReminders,
  descriptions,
  notificationTarget,
  reminderPlan,
  type ExtraReminder,
  type ReminderPlan,
  type SystemReminder,
} from '../domain/selectors/reminderPlan'
import css from './AndroidReminders.module.css'

export const isAndroid = Capacitor.getPlatform() === 'android'
const browser =
  !isAndroid &&
  typeof window !== 'undefined' &&
  window.isSecureContext &&
  typeof window.Notification === 'function' &&
  typeof Notification.requestPermission === 'function'
const categories = {
  study: ['studyNotifications', '学习与短休后台提醒', '学习到点或短休结束时提醒。'],
  nap: [
    'napAlarm',
    isAndroid ? '锁屏午休闹钟' : '午休结束通知',
    isAndroid ? '锁屏响铃需开启通知和闹钟音量，轻触可停止。' : '仅发送桌面通知，请另设唤醒闹钟。',
  ],
  activity: ['activityNotifications', '运动与折返提醒', '定时运动结束或往返步行到达折返点时提醒。'],
  plan: [
    'planNotifications',
    '今日日程通知',
    '仅提醒勾选了提醒的计划，专注、午休和免打扰期间暂停。',
  ],
  course: ['courseNotifications', '课程出发提醒', '按课表中的课前预留时间提醒。'],
  bed: ['bedNotifications', '睡前收尾通知', '按休息页设置的每日收尾时间提醒。'],
  care: [
    'careNotifications',
    '杉团关怀通知',
    '需开启空档关怀建议。今天 10 点、16 点有空时提醒，支持稍后再说。',
  ],
} as const
type Category = keyof typeof categories
type Access = { granted: boolean; exact?: boolean; count?: number } & Partial<
  Record<Category | 'silent', boolean>
>
type Tap = { session: string; kind?: string }
type Queue = Partial<ReminderPlan> & { items: ExtraReminder[] }
interface NativeReminders {
  requestNotices(): Promise<Access>
  settings(options: { exact: boolean }): Promise<void>
  sync(options: Queue): Promise<Access>
  addListener(event: 'openTimer', handler: (data: Tap) => void): Promise<PluginListenerHandle>
}
const native = registerPlugin<NativeReminders>('CampusReminders')
const Status = createContext<{ access?: Access; failed: boolean; refresh: () => void }>({
  failed: false,
  refresh: () => {},
})
export function AndroidReminders({ children }: { children: ReactNode }) {
  return isAndroid || browser ? <DeviceTimers>{children}</DeviceTimers> : children
}

// Desktop timers are best effort while this tab is running. Only Android persists the queue.
function scheduleDesktop(
  items: SystemReminder[],
  now: () => number,
  open: (data: Tap) => void,
  fail: () => void,
) {
  const visible = new Set<Notification>()
  const dismiss = () => {
    if (!document.hidden) {
      visible.forEach((n) => n.close())
      visible.clear()
    }
  }
  document.addEventListener('visibilitychange', dismiss)
  const timers = items.map((item) =>
    window.setTimeout(
      () => {
        if (
          !document.hidden ||
          Notification.permission !== 'granted' ||
          now() >= ('expires' in item ? item.expires : item.due + 600000)
        )
          return
        const [title, body] = descriptions[item.kind]
        try {
          const notice = new Notification(title, {
            body,
            tag: 'campus-' + item.kind,
            silent: item.silent,
          })
          visible.add(notice)
          notice.onclose = () => visible.delete(notice)
          notice.onerror = fail
          notice.onclick = () => {
            window.focus()
            open(item)
            notice.close()
          }
        } catch {
          fail()
        }
      },
      Math.max(0, item.due - now()),
    ),
  )
  return () => {
    timers.forEach((id) => clearTimeout(id))
    document.removeEventListener('visibilitychange', dismiss)
    visible.forEach((n) => n.close())
  }
}

function DeviceTimers({ children }: { children: ReactNode }) {
  const { state, place, services } = useApp()
  const navigate = useNavigate()
  const [access, setAccess] = useState<Access>()
  const [failed, setFailed] = useState(false)
  const [revision, refresh] = useState(0)
  const target = useRef({ state, navigate })
  useLayoutEffect(() => {
    target.current = { state, navigate }
  }, [state, navigate])
  const clock = services.clock
  const open = useCallback(
    ({ kind, session }: Tap) => {
      const { state, navigate } = target.current
      const path = notificationTarget(state, kind, session, clock.now())
      if (path) navigate(path, { replace: true })
    },
    [clock],
  )
  useEffect(() => {
    const opened = isAndroid ? native.addListener('openTimer', open) : undefined
    let day = dayKey(clock.now())
    const visible = () => {
      if (!document.hidden) {
        day = dayKey(clock.now())
        refresh((n) => n + 1)
      }
    }
    const daily = window.setInterval(() => {
      if (day !== dayKey(clock.now())) visible()
    }, 60000)
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearInterval(daily)
      document.removeEventListener('visibilitychange', visible)
      void opened?.then((listener) => listener.remove())
    }
  }, [clock, open])

  // Only anonymous event IDs and deadlines cross the bridge. Keep unchanged deadlines stable.
  const now = clock.now()
  const queue = JSON.stringify({
    ...reminderPlan(state, place, now),
    items: additionalReminders(state, place, now),
  })
  useEffect(() => {
    let current = true
    const payload: Queue = JSON.parse(queue)
    const fail = () => {
      if (current) setFailed(true)
    }
    const set = (result: Access) => {
      if (current) {
        setAccess(result)
        setFailed(false)
      }
    }
    let cleanup: (() => void) | undefined
    if (isAndroid) void native.sync(payload).then(set).catch(fail)
    else {
      const granted = Notification.permission === 'granted'
      const { items, ...timer } = payload
      const events = timer.kind ? [timer as ReminderPlan, ...items] : items
      // Resolve permission asynchronously, as with the native bridge.
      void Promise.resolve({ granted }).then(set)
      if (granted) cleanup = scheduleDesktop(events, () => clock.now(), open, fail)
    }
    return () => {
      current = false
      cleanup?.()
    }
  }, [queue, revision, clock, open])
  return (
    <Status.Provider value={{ access, failed, refresh: () => refresh((n) => n + 1) }}>
      {failed && (
        <div role="alert">
          系统提醒同步失败，请核对提醒并另设闹钟。
          <button onClick={() => refresh((n) => n + 1)}>重试</button>
        </div>
      )}
      {children}
    </Status.Provider>
  )
}

export function SystemSettings() {
  const { access } = useContext(Status)
  const { state } = useApp()
  const [settingsFailed, setSettingsFailed] = useState(false)
  const enabled = Object.values(categories).some(([key]) => state.preferences[key])
  if (!isAndroid && !browser) return null
  return (
    <section className="panel">
      <h2>{isAndroid ? '安卓系统提醒' : '桌面通知'}</h2>
      <small>
        {isAndroid
          ? '请在手机系统中允许锁屏通知。课表与睡前提醒每次打开时更新未来 7 天，重启后恢复未到期提醒。系统勿扰、省电或强行停止可能影响送达。'
          : '请保留此标签页。切到后台时可接收桌面通知，关闭页面或浏览器休眠后可能无法送达。'}
        通知不显示课程名、地点或健康记录。
      </small>
      {(Object.keys(categories) as Category[]).map((type) => (
        <ReminderSwitch key={type} type={type} inSettings />
      ))}
      {isAndroid && (
        <>
          {access?.granted && access.count !== undefined && (
            <small>系统已安排 {access.count} 条提醒。</small>
          )}
          <div className="row">
            <button
              className="secondary"
              type="button"
              onClick={() =>
                void native.settings({ exact: false }).catch(() => setSettingsFailed(true))
              }
            >
              系统通知设置
            </button>
            {enabled && access?.granted && !access.exact && (
              <button
                className="secondary"
                type="button"
                onClick={() =>
                  void native.settings({ exact: true }).catch(() => setSettingsFailed(true))
                }
              >
                允许准时提醒
              </button>
            )}
          </div>
          {settingsFailed && <small role="alert">请从手机设置打开本应用的通知权限。</small>}
        </>
      )}
    </section>
  )
}

export function ReminderSwitch({
  type,
  inSettings = false,
}: {
  type: Category
  inSettings?: boolean
}) {
  const { state, send, place, services } = useApp()
  const { access, failed, refresh } = useContext(Status)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)
  const [error, setError] = useState(false)
  if (!isAndroid && !(inSettings && browser)) return null
  const [key, label, help] = categories[type]
  const enabled = !!state.preferences[key]
  const now = services.clock.now()
  const night = (state.windDowns[0]?.quietUntil ?? 0) > now
  const quiet = prefersQuiet(state, place, now) || (type === 'nap' && night)
  const blocked =
    access && (!access.granted || access[type] === false || (quiet && access.silent === false))
  const needNotification = (denied && !access?.granted) || (enabled && blocked)
  const needExact = isAndroid && enabled && access && !access.exact && !needNotification
  async function toggle(on: boolean) {
    setError(false)
    if (!on) {
      setDenied(false)
      send({ type: 'preferences', patch: { [key]: false } })
      return
    }
    setBusy(true)
    try {
      const status = isAndroid
        ? await native.requestNotices()
        : { granted: (await Notification.requestPermission()) === 'granted' }
      setDenied(!status.granted)
      if (status.granted) send({ type: 'preferences', patch: { [key]: true } })
      refresh()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const missing =
    type === 'bed' && !state.preferences.closeTime
      ? '请先在休息页设置每日收尾时间。'
      : type === 'course' && !state.timetable?.courses.length
        ? '请先在课表中添加课程。'
        : type === 'care' && !(state.agent?.care ?? state.agent?.mode === 'agent')
          ? '请先开启上方的空档关怀建议。'
          : undefined
  const message =
    error || failed
      ? '暂时无法设置系统提醒，请另设闹钟。'
      : needNotification
        ? isAndroid
          ? '请在系统通知设置中允许提醒，并检查对应类别和铃声。'
          : '请在浏览器的网站权限中允许通知。'
        : needExact
          ? '提醒可能延迟。请允许“闹钟和提醒”后再锁屏。'
          : !enabled && type === 'nap' && isAndroid
            ? '关闭时仅在前台提示，锁屏请另设闹钟。'
            : enabled && night && type === 'study'
              ? '夜间静音期间不发送学习提醒。'
              : enabled && quiet
                ? type === 'plan' || type === 'care'
                  ? '当前为安静模式，暂停此类提醒。'
                  : '当前为安静模式，仅显示无声通知。'
                : help
  return (
    <div className={css.row}>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
        {label}
      </label>
      <small role="status">
        {message}
        {enabled && missing}
      </small>
      {isAndroid && !inSettings && (needNotification || needExact) && (
        <button
          type="button"
          className="secondary"
          onClick={() => void native.settings({ exact: !!needExact }).catch(() => setError(true))}
        >
          {needExact ? '允许准时提醒' : '系统通知设置'}
        </button>
      )}
    </div>
  )
}
