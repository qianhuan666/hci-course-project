import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useNavigate } from 'react-router-dom'
import { useApp } from './state'
import { activePath, prefersQuiet } from '../domain/selectors'
import { reminderPlan, type ReminderPlan } from '../domain/selectors/reminderPlan'
import css from './AndroidReminders.module.css'

type Access = {
  granted: boolean
  exact: boolean
  nap: boolean
  study: boolean
  silent: boolean
}
interface NativeReminders {
  requestNotices(): Promise<Access>
  settings(options: { exact: boolean }): Promise<void>
  sync(options: Partial<ReminderPlan>): Promise<Access>
  addListener(
    event: 'openTimer',
    handler: (data: { session: string }) => void,
  ): Promise<PluginListenerHandle>
}
export const isAndroid = Capacitor.getPlatform() === 'android'
const native = registerPlugin<NativeReminders>('CampusReminders')
const Status = createContext<{ access?: Access; failed: boolean; refresh: () => void }>({
  failed: false,
  refresh: () => {},
})

export function AndroidReminders({ children }: { children: ReactNode }) {
  return isAndroid ? <DeviceTimers>{children}</DeviceTimers> : children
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
  useEffect(() => {
    const opened = native.addListener('openTimer', ({ session }) => {
      const { state, navigate } = target.current
      const path = activePath(state)
      if (path && session && session === state.runtime.activeRef?.id)
        navigate(path, { replace: true })
    })
    const visible = () => {
      if (!document.hidden) refresh((n) => n + 1)
    }
    document.addEventListener('visibilitychange', visible)
    return () => {
      document.removeEventListener('visibilitychange', visible)
      void opened.then((listener) => listener.remove())
    }
  }, [])

  // The bridge only needs the current timer, never notes, task names or camera data.
  const plan = reminderPlan(state, place, services.clock.now())
  const { kind, session, due, silent } = plan ?? {}
  useEffect(() => {
    let current = true
    native
      .sync({ kind, session, due, silent })
      .then((result) => {
        if (current) {
          setAccess(result)
          setFailed(false)
        }
      })
      .catch(() => {
        if (current) setFailed(true)
      })
    return () => {
      current = false
    }
  }, [kind, session, due, silent, revision])
  return (
    <Status.Provider value={{ access, failed, refresh: () => refresh((n) => n + 1) }}>
      {failed && plan && (
        <div role="alert">
          系统提醒安排失败，请另设闹钟。<button onClick={() => refresh((n) => n + 1)}>重试</button>
        </div>
      )}
      {children}
    </Status.Provider>
  )
}

export function ReminderSwitch({ type }: { type: 'study' | 'nap' }) {
  const { state, send, place, services } = useApp()
  const { access, failed, refresh } = useContext(Status)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)
  const [error, setError] = useState(false)
  if (!isAndroid) return null
  const nap = type === 'nap'
  const key = nap ? 'napAlarm' : 'studyNotifications'
  const enabled = !!state.preferences[key]
  const now = services.clock.now()
  const night = (state.windDowns[0]?.quietUntil ?? 0) > now
  const quiet = prefersQuiet(state, place, now) || (nap && night)
  const blocked = access && (!access.granted || !access[quiet ? 'silent' : type])
  const needNotification = (denied && !access?.granted) || (enabled && blocked)
  const needExact = enabled && access && !access.exact && !needNotification
  async function toggle(on: boolean) {
    setError(false)
    if (!on) {
      setDenied(false)
      send({ type: 'preferences', patch: { [key]: false } })
      return
    }
    setBusy(true)
    try {
      const status = await native.requestNotices()
      setDenied(!status.granted)
      if (status.granted) send({ type: 'preferences', patch: { [key]: true } })
      refresh()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const message =
    error || failed
      ? '暂时无法设置系统提醒，请另设闹钟。'
      : needNotification
        ? '请在系统通知设置中允许提醒，并检查对应类别和铃声。'
        : needExact
          ? '提醒可能延迟。请允许“闹钟和提醒”后再锁屏。'
          : !enabled
            ? nap
              ? '关闭时仅在前台提示，锁屏请另设闹钟。'
              : '开启后，离开应用也能收到学习和短休提醒。'
            : !access
              ? '正在检查系统权限…'
              : !nap && night
                ? '夜间静音期间不发送学习提醒。'
                : quiet
                  ? '当前为安静模式，仅显示无声通知。'
                  : nap
                    ? '锁屏到点响铃，轻触通知可停止。请检查系统闹钟音量。'
                    : '后台到点发送通知，点击可返回当前任务。'
  return (
    <div className={css.row}>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
        {nap ? '锁屏午休闹钟' : '学习与短休后台提醒'}
      </label>
      <small role="status">{message}</small>
      {(needNotification || needExact) && (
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
