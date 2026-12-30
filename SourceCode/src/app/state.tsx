import { planSchema, type HealthPlan } from '../domain/wellbeing'
import { dayKey } from '../domain/time'
import {
  createContext,
  useContext,
  useState,
  useReducer,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from 'react'
import { initialState, type Snapshot, type Place } from '../domain/model'
import { reducer } from '../domain/reducer'
import type { Action, Command } from '../domain/commands'
import type { Services, ContextHint } from '../ports'
import { closeSpan, timeOf } from '../domain/time'
import { resolveHint, currentActivity } from '../domain/selectors'

type AdviceChoice = { key: string; offset: number; inconvenient?: boolean }
type History = { current: Snapshot; undo?: Snapshot }
// Only the current snapshot reaches storage. Never roll back a later edit.
function withUndo(history: History, action: Action | Snapshot | 'undo' | 'dismiss'): History {
  if (action === 'dismiss') return { current: history.current }
  if (action === 'undo') return { current: history.undo ?? history.current }
  if ('schemaVersion' in action) return { current: action }
  const { command } = action
  const current = reducer(history.current, action)
  if (
    command.type === 'visibility' ||
    command.type === 'studyView' ||
    command.type === 'setSound' ||
    command.type === 'agentProfile' ||
    (command.type === 'preferences' && command.patch.homeAvatarPosition)
  )
    return { current, undo: history.undo && reducer(history.undo, action) }
  if (command.type === 'deleteRecord' || (command.type === 'checkIn' && command.answer === null))
    return { current, undo: history.current }
  return { current }
}

type ActivityConfirmation = Extract<Command, { type: 'confirmActivity' }>
type RestSave = Extract<Command, { type: 'closeDay' | 'saveSleep' | 'saveDraft' }>
type SportCommand = Extract<Command, { type: 'logSport' | 'logWalk' }>
type Value = {
  campusWeather: { current: import('../domain/weather').WeatherSnapshot | undefined }
  firstVisit: boolean
  persistDay: (
    expected: HealthPlan | undefined,
    plan: HealthPlan | undefined,
    undo?: boolean,
  ) => boolean
  saveSport: (command: SportCommand) => string | undefined
  saveRest: (command: RestSave) => string | undefined
  lastSavedMove?: string
  confirmSession: (command: ActivityConfirmation, feeling?: string) => boolean
  moveDraft: { current: { id: string; count: number; source: 'sensor' | 'pose' } | null }
  reachDraft: { current: { id: string; count: number } | null }
  state: Snapshot
  send: (command: Command) => string
  services: Services
  restoredId?: string
  place?: Place
  choosePlace: (place?: Place) => void
  minutes?: number
  chooseMinutes: (minutes?: number) => void
  choice?: AdviceChoice
  setChoice: (value?: AdviceChoice) => void
  undoDelete?: () => void
  dismissUndo: () => void
  clear: () => void
  updateReviews: (rows: NonNullable<Snapshot['aiReviews']>) => boolean
}
const AppContext = createContext<Value | null>(null)
export function useApp() {
  const value = useContext(AppContext)
  if (!value) throw new Error('缺少 AppProvider')
  return value
}
export function useNow() {
  const {
    services: { clock },
  } = useApp()
  const [now, setNow] = useState(() => clock.now())
  useEffect(() => {
    const update = () => setNow(clock.now())
    const timer = setInterval(update, 1000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [clock])
  return now
}

function load(services: Services) {
  try {
    const stored = services.store.load()
    const snapshot = stored ?? initialState()
    const reach = currentActivity(snapshot)
    if (reach?.kind === 'reach' && reach.status === 'active') {
      closeSpan(reach.runningSpans, snapshot.savedAt)
      reach.status = 'paused'
    }
    // A crashed tab gives no evidence of visibility after the last saved event.
    if (snapshot.sound && (snapshot.sound.preview || snapshot.sound.until <= services.clock.now()))
      delete snapshot.sound
    closeSpan(snapshot.studyViews, snapshot.savedAt)
    closeSpan(snapshot.studyAway, snapshot.savedAt)
    return { snapshot, blocked: false, firstVisit: !stored }
  } catch {
    return { snapshot: initialState(), blocked: true, firstVisit: false }
  }
}
export function AppProvider({ services, children }: { services: Services; children: ReactNode }) {
  // Keep unconfirmed totals across in-app navigation, outside the persisted snapshot.
  const campusWeather = useRef<Value['campusWeather']['current']>(undefined)
  const moveDraft = useRef<Value['moveDraft']['current']>(null)
  const reachDraft = useRef<{ id: string; count: number } | null>(null)
  const [boot, setBoot] = useState(() => load(services))
  const [{ current: state, undo }, dispatch] = useReducer(withUndo, { current: boot.snapshot })
  const [choice, setChoice] = useState<AdviceChoice>()
  const [lastSavedMove, setLastSavedMove] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [manual, setManual] = useState<ContextHint | null>(null)
  const [hint, setHint] = useState<ContextHint | null>(null)
  const persisted = useRef(boot.snapshot)
  const send = useCallback(
    (command: Command) => {
      if (
        [
          'startActivity',
          'startStudy',
          'closeDay',
          'checkIn',
          'tryAnother',
          'preferences',
        ].includes(command.type)
      )
        setChoice(undefined)
      if (command.type === 'startActivity' || command.type === 'startStudy')
        setManual((prev) => (prev ? { ...prev, availableSec: undefined } : prev))
      const id = services.newId()
      dispatch({ command, stamp: { now: services.clock.now(), id } })
      return id
    },
    [services],
  )
  function commitSnapshot(next: Snapshot) {
    try {
      services.store.save(next)
    } catch {
      return false
    }
    persisted.current = next
    setFailed(false)
    dispatch(next)

    return true
  }
  function persistDay(
    expected: HealthPlan | undefined,
    plan: HealthPlan | undefined,
    undo = false,
  ) {
    if (
      boot.blocked ||
      state.agent?.permission === 'suggest' ||
      JSON.stringify(state.healthPlan) !== JSON.stringify(expected)
    )
      return false
    const now = services.clock.now()
    if (plan && (!planSchema.safeParse(plan).success || (!undo && plan.date !== dayKey(now))))
      return false
    // The timed plan is also the source for the timetable and foreground reminders.
    // Commit these together. Undo changes this field alone, never health records.
    return commitSnapshot({ ...state, healthPlan: plan, savedAt: now })
  }
  function saveSport(command: SportCommand) {
    if (boot.blocked || state.agent?.permission === 'suggest') return
    const stamp = { id: services.newId(), now: services.clock.now() }
    const next = reducer(state, { command, stamp })
    const id = 'a-' + stamp.id
    if (next.activities[0]?.id !== id || !commitSnapshot(next)) return
    return id
  }
  function saveRest(command: RestSave) {
    if (boot.blocked) return
    const stamp = { id: services.newId(), now: services.clock.now() }
    const next = reducer(state, { command, stamp })
    if (command.type === 'closeDay' && next.windDowns[0]?.id !== 'w-' + stamp.id) return
    if (
      command.type === 'saveSleep' &&
      !next.sleep.some(
        (r) =>
          r.id === (command.recordId ?? 'sleep-' + stamp.id) &&
          r.awakeAt === command.awakeAt &&
          r.asleepAt === command.asleepAt,
      )
    )
      return
    if (!commitSnapshot(next)) return
    if (command.type === 'closeDay') setChoice(undefined)
    return stamp.id
  }
  // Keep the editable session open until the confirmed record is actually stored.
  function confirmSession(command: ActivityConfirmation, feeling?: string) {
    if (boot.blocked || currentActivity(state)?.id !== command.activityId) return false
    let next = reducer(state, {
      command,
      stamp: { id: services.newId(), now: services.clock.now() },
    })
    if (!next.activities.some((a) => a.id === command.activityId && a.status === 'confirmed'))
      return false
    if (feeling)
      next = reducer(next, {
        command: {
          type: 'checkIn',
          phase: 'after',
          activityId: command.activityId,
          answer: feeling,
        },
        stamp: { id: services.newId(), now: services.clock.now() },
      })
    if (!commitSnapshot(next)) return false
    if (currentActivity(state)?.kind !== 'nap') setLastSavedMove(command.activityId)
    moveDraft.current = null
    return true
  }
  const save = useCallback(() => {
    if (boot.blocked || persisted.current === state) return
    try {
      services.store.save(state)
      persisted.current = state
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [state, services, boot.blocked])
  useEffect(save, [save])
  useEffect(() => {
    const controller = new AbortController()
    services.context
      .read(services.clock.now(), controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setHint(value)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [services])
  useEffect(() => {
    const visibility = () => send({ type: 'visibility', hidden: document.hidden })
    if (!document.hidden && boot.snapshot.runtime.lastHiddenAt !== undefined) visibility()
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [boot, send])
  function clear() {
    try {
      reachDraft.current = null
      services.store.clear()
      const snapshot = initialState()
      persisted.current = snapshot
      dispatch(snapshot)
      setBoot({ snapshot, blocked: false, firstVisit: true })
      setFailed(false)
      moveDraft.current = null
      setManual(null)
      setChoice(undefined)
      setHint(null)
    } catch {
      setFailed(true)
    }
  }
  function retryRead() {
    if (state !== boot.snapshot && !window.confirm('重新读取会替换本次临时记录，是否继续？')) return
    const next = load(services)
    if (!next.blocked) {
      persisted.current = next.snapshot
      dispatch(next.snapshot)
      setBoot(next)
      setFailed(false)
    }
  }
  const current = resolveHint(manual, hint, services.clock.now())
  const place = current?.place
  const minutes = current?.availableSec ? Math.floor(current.availableSec / 60) : undefined
  function chooseContext(place?: Place, minutes?: number) {
    setChoice(undefined)
    setManual({
      place,
      availableSec: minutes ? minutes * 60 : undefined,
      observedAt: services.clock.now(),
      expiresAt: Number.MAX_SAFE_INTEGER,
      source: 'manual',
      reasons: ['手动选择'],
    })
  }
  return (
    <AppContext.Provider
      value={{
        campusWeather,
        reachDraft,
        lastSavedMove,
        confirmSession,
        firstVisit: boot.firstVisit,
        saveSport,
        persistDay,
        saveRest,
        moveDraft,
        state,
        send,
        services,
        restoredId: boot.snapshot.runtime.activeRef?.id,
        place,
        choosePlace: (v) => chooseContext(v, minutes),
        minutes,
        chooseMinutes: (v) => chooseContext(place, v),
        choice,
        setChoice,
        undoDelete: undo ? () => dispatch('undo') : undefined,
        dismissUndo: () => dispatch('dismiss'),
        clear,
        updateReviews: (rows) =>
          !boot.blocked &&
          commitSnapshot({ ...state, aiReviews: rows, savedAt: services.clock.now() }),
      }}
    >
      <Appearance>
        {boot.blocked && (
          <div role="alert">
            原记录无法读取，已暂停自动保存以保护原数据。{' '}
            <button onClick={retryRead}>重新读取原记录</button>
          </div>
        )}
        {failed && (
          <div role="alert">
            本机存储操作失败，更改仅本次有效。 <button onClick={save}>重试保存</button>
          </div>
        )}
        {children}
      </Appearance>
    </AppContext.Provider>
  )
}

function Appearance({ children }: { children: ReactNode }) {
  const { state } = useApp()
  const hour = Number(timeOf(useNow()).slice(0, 2))
  return (
    <div
      data-reduced={state.preferences.reducedMotion}
      data-theme={hour >= 20 || hour < 6 ? 'night' : 'day'}
    >
      {children}
    </div>
  )
}
