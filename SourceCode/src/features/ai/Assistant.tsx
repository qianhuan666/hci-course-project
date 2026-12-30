import { AgentProvider } from './AgentState'
import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useState,
  useRef,
  useCallback,
  useLayoutEffect,
  type ReactNode,
} from 'react'
import { ChevronRight } from 'lucide-react'
import { complete, type Config } from './client'
import type { Period, Scope } from './summary'
import mark from '../../ui/mark.svg'
import css from './Assistant.module.css'

const Panel = lazy(() => import('./Panel'))
export type ChatScene = 'today' | 'study' | 'move' | 'rest'
export type Launch = {
  steps?: import('../../domain/wellbeing').HealthAction[]
  scene?: ChatScene
  onFold?: () => void
  onQuiet?: () => void
  pausedCamera?: boolean
  mode?: 'agent' | 'chat' | 'settings' | 'day' | 'week' | 'plan' | 'health' | 'listen'
  period?: Period
  caption?: string
  task?: string
}
export type Turn = {
  question: string
  answer: string
  local?: import('./summary').LocalCard[]
  review?: 'day' | 'week'
  period?: Period
  caption?: string
  shared?: Scope[]
  at: number
}
export type Session = {
  connectionFailed?: boolean
  config?: Config
  grants: Scope[]
  turns: Turn[]
}
const empty: Session = { grants: [], turns: [] }
const Assistant = createContext<{
  open: (launch: Launch) => void
  clearTurns: () => void
  reset: () => void
  connected: boolean
  coach?: {
    host: string
    review: (summary: string, controller: AbortController) => Promise<string>
  }
  registerCamera: (pause: () => boolean) => () => void
}>({
  open: () => {},
  clearTurns: () => {},
  reset: () => {},
  connected: false,
  registerCamera: () => () => {},
})
export const useAssistant = () => useContext(Assistant)

// Stop camera input synchronously, even while the lazy dialog is loading.
export function usePauseCameraForChat(pause: () => boolean) {
  const { registerCamera } = useAssistant()
  useLayoutEffect(() => registerCamera(pause), [pause, registerCamera])
}

export function AssistantProvider({ children }: { children: ReactNode }) {
  const [generation, resetWorkspace] = useState(0)
  const [session, setSession] = useState<Session>(empty)
  const [launch, open] = useState<Launch>()
  const cameras = useRef(new Set<() => boolean>())
  const registerCamera = useCallback((pause: () => boolean) => {
    const list = cameras.current
    list.add(pause)
    return () => {
      list.delete(pause)
    }
  }, [])
  return (
    <Assistant.Provider
      value={{
        registerCamera,
        open: (next) => {
          let pausedCamera = false
          for (const pause of cameras.current) if (pause()) pausedCamera = true
          open({ ...next, pausedCamera })
        },
        clearTurns: () => setSession((prev) => ({ ...prev, turns: [] })),
        reset: () => {
          resetWorkspace((n) => n + 1)
          setSession(empty)
          open(undefined)
        },
        coach:
          session.config && !session.connectionFailed
            ? {
                host: new URL(session.config.url).host,
                review: (summary, controller) =>
                  complete(
                    session.config!,
                    [
                      {
                        role: 'system',
                        content:
                          '你是杉团。仅按本次用户核对的运动统计，用两句中文总结体验，提供可选的休息建议。不要评判动作是否正确，不推断未记录的身体情况，不作医疗判断。',
                      },
                      { role: 'user', content: summary },
                    ],
                    controller,
                  ),
              }
            : undefined,
        connected: !!session.config && !session.connectionFailed,
      }}
    >
      <AgentProvider config={session.config} key={generation}>
        {children}
        {launch && (
          <Suspense fallback={<div role="status">正在打开杉团…</div>}>
            <Panel
              key={launch.mode}
              launch={launch}
              session={session}
              update={setSession}
              close={() => open(undefined)}
            />
          </Suspense>
        )}
      </AgentProvider>
    </Assistant.Provider>
  )
}
export function Ask({ label, ...launch }: Launch & { label: string }) {
  const { open } = useAssistant()
  return (
    <button type="button" className={css.entry} onClick={() => open(launch)}>
      <img src={mark} width="26" height="28" alt="" />
      <b>{label}</b>
      {launch.mode === 'chat' && <span>查记录，聊聊今天</span>}
      <ChevronRight size={17} />
    </button>
  )
}
