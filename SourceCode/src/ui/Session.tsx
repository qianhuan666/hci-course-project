import { available } from '../domain/timetable'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useApp, useNow } from '../app/state'
import { currentActivity, windDownDue, prefersQuiet, activePath, isMove } from '../domain/selectors'
import { elapsed } from '../domain/time'
import type { Activity } from '../domain/model'
import styles from './Session.module.css'

let sound: AudioContext | undefined
export function enableChime() {
  try {
    sound ??= new AudioContext()
    void sound.resume().catch(() => {})
  } catch {
    /* Visual prompts remain available. */
  }
}
export function playChime(frequency = 660) {
  if (!sound || sound.state !== 'running' || document.hidden) return false
  const tone = sound.createOscillator()
  const volume = sound.createGain()
  const at = sound.currentTime
  tone.frequency.value = frequency
  volume.gain.setValueAtTime(0, at)
  volume.gain.linearRampToValueAtTime(0.08, at + 0.03)
  volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.7)
  tone.connect(volume).connect(sound.destination)
  tone.start(at)
  tone.stop(at + 0.75)
  return true
}
export function RestSound() {
  const { state, send, place } = useApp()
  const now = useNow()
  const quiet = prefersQuiet(state, place, now) || (state.windDowns[0]?.quietUntil ?? 0) > now
  return (
    <label className={styles.sound}>
      <input
        type="checkbox"
        checked={!quiet && !!state.preferences.restSound}
        disabled={quiet}
        onChange={(e) => {
          if (e.target.checked) enableChime()
          send({ type: 'preferences', patch: { restSound: e.target.checked } })
        }}
      />
      {quiet ? '静音中 · 仅文字提醒' : '到点轻响一声（仅前台）'}
    </label>
  )
}
export function restRemaining(activity: Activity, now: number) {
  return activity.deadline
    ? Math.ceil((activity.deadline - now) / 1000)
    : (activity.plannedSec ?? 0) - elapsed(activity.runningSpans, now)
}
// Returning from another page or a suspended tab may require a duration check.
export function useRestReturn(activity: Activity | undefined) {
  const { restoredId, services } = useApp()
  const origin = useLocation().state
  const [returned, setReturned] = useState(
    () =>
      !!activity &&
      (restoredId === activity.id || origin?.startedId !== activity.id) &&
      (activity.kind === 'break' ||
        (activity.kind === 'nap' && restRemaining(activity, services.clock.now()) <= 0)),
  )
  useEffect(() => {
    if (!activity || (activity.kind !== 'break' && activity.kind !== 'nap')) return
    const check = () => {
      if (!document.hidden)
        setReturned(activity.kind === 'break' || restRemaining(activity, services.clock.now()) <= 0)
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) check()
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', restore)
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', restore)
    }
  }, [activity, services])
  return [returned, setReturned] as const
}
export function SessionNotice() {
  const { state, place } = useApp()
  const now = useNow()
  const { pathname } = useLocation()
  const a = currentActivity(state)
  const quiet = (state.windDowns[0]?.quietUntil ?? 0) > now
  const done = a && (a.kind === 'nap' || a.kind === 'break') && restRemaining(a, now) <= 0
  const sounded = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!done || !a) {
      sounded.current = undefined
      return
    }
    if (sounded.current === a.id) return
    sounded.current = a.id
    if (
      a.chime &&
      !quiet &&
      !prefersQuiet(state, place, now) &&
      !document.hidden &&
      restRemaining(a, now) >= -2
    )
      playChime()
  }, [done, a, now, quiet, state, place])
  const path = activePath(state)
  if (done && path && path !== pathname && pathname !== '/today')
    return (
      <Link className="notice" to={path}>
        {a.kind === 'nap' ? '午休' : '短休'}时间到了 · 核对记录
      </Link>
    )
  if (
    a &&
    path &&
    path !== pathname &&
    isMove(a) &&
    a.status === 'active' &&
    state.preferences.activityNotifications
  ) {
    const turn =
      a.route?.roundTrip &&
      a.route.turnSec === undefined &&
      elapsed(a.runningSpans, now) >= a.route.minutes * 60
    if (a.plannedSec && restRemaining(a, now) <= 0)
      return (
        <Link className="notice" to={path}>
          运动计时到点 · 核对进度
        </Link>
      )
    if (turn)
      return (
        <Link className="notice" to={path}>
          已到预计折返时间 · 查看路线
        </Link>
      )
  }
  if (
    state.preferences.courseNotifications &&
    state.timetable &&
    !quiet &&
    !path &&
    pathname !== '/today/schedule' &&
    !prefersQuiet(state, place, now)
  ) {
    const { next, leave } = available(state.timetable, now)
    if (next && leave !== undefined && leave <= now && now < next.start + 5 * 60000)
      return (
        <Link className="notice" to="/today/schedule">
          {next.start <= now ? '课程已开始' : '课程出发时间到了'} · 查看课表
        </Link>
      )
  }
  if (
    !windDownDue(state, now) ||
    (pathname === '/today' && state.agent?.mode !== 'agent') ||
    pathname === '/wind-down' ||
    pathname === '/settings' ||
    pathname === '/sleep' ||
    pathname.includes('records/')
  )
    return null
  return (
    <Link className="notice" to="/wind-down">
      {state.preferences.closeTime} · 到睡前收尾时间了，给明天留句话
    </Link>
  )
}
