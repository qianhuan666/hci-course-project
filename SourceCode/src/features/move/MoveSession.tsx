import { useLayoutEffect, useRef } from 'react'
import { Outlet, useLocation, useOutletContext } from 'react-router-dom'
import type { Category } from './MoveCatalog'

export type ExerciseId = 'walk' | 'run' | 'squat' | 'jumping-jack'
type SetupDraft = { picked?: ExerciseId; minutes: string; custom: boolean }
type Session = {
  entry?: string
  category?: Category
  scene?: string
  setup?: SetupDraft
  top?: number
  dismissed?: boolean
}
// Scope unsaved choices to one visit to the movement pages.
export function MoveSession() {
  const session = useRef<Session>({})
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    if (pathname !== '/move') window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname])
  return <Outlet context={session} />
}
export const useMoveSession = () => useOutletContext<React.RefObject<Session>>()
export function phoneSteps() {
  return (
    window.isSecureContext &&
    typeof DeviceMotionEvent !== 'undefined' &&
    navigator.maxTouchPoints > 0
  )
}
