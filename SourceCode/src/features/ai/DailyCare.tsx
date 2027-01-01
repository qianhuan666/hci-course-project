import { recordCare } from '../../domain/carePreferences'
import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useApp, useNow } from '../../app/state'
import { dayKey } from '../../domain/time'
import { careOffer } from '../../domain/guidance'
import { useAgent } from './AgentState'
import { useAssistant } from './Assistant'
import css from './Daily.module.css'

export function DailyCare({ home = false }: { home?: boolean }) {
  const { pathname } = useLocation()
  const { state, place, minutes } = useApp()
  const { profile, patch, draft, steps, respond, turns, tab, busy, sharing, text } = useAgent()
  const { open } = useAssistant()
  const now = useNow()
  const [option, change] = useState({ key: '', index: 0 })
  const [visible, show] = useState(!document.hidden)
  useEffect(() => {
    const update = () => show(!document.hidden)
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  const offer =
    visible && (home || state.healthPlan?.foregroundReminder)
      ? careOffer(state, now, place, minutes)
      : undefined
  const managed = pathname === '/agent'
  const enabled =
    visible &&
    offer &&
    !busy &&
    !sharing &&
    !draft &&
    !steps &&
    !text &&
    (!managed || (tab === 'chat' && !turns.length) || offer.scheduled) &&
    (home
      ? offer.scheduled || managed || !state.preferences.showHomeAdvice
      : offer.scheduled &&
        !['/today', '/agent'].includes(pathname) &&
        !pathname.startsWith('/agent/') &&
        !pathname.includes('mirror') &&
        !pathname.includes('stretch'))
  const key = enabled ? offer.key : undefined
  const last = profile.lastPrompt
  const surface = managed ? 'agent' : pathname === '/today' ? 'today' : 'task'
  useEffect(() => {
    if (key && last?.key !== key && !document.querySelector('dialog[open]'))
      patch({ lastPrompt: { key, at: now, handled: false, surface }, deferUntil: undefined })
  }, [key, last, now, patch, surface])
  if (
    !enabled ||
    !offer ||
    !key ||
    last?.key !== key ||
    (last.surface && last.surface !== surface) ||
    now - last.at > 10 * 60000
  )
    return null

  const response = (choice: 'accept' | 'later' | 'dismiss') =>
    offer.scheduled ? {} : recordCare(profile, choice, now)
  function dismiss(today = false) {
    if (last)
      patch({
        ...response(today ? 'dismiss' : 'accept'),
        lastPrompt: { ...last, handled: true },
        dismissed: today ? dayKey(now) : undefined,
      })
  }
  if (offer.scene === 'support')
    return (
      <section className={css.nudge} aria-label="杉团关怀">
        <div className={css.caption}>
          <b>{offer.reason}</b>
          <details>
            <summary>为什么这样建议？</summary>
            <small>{offer.basis}</small>
          </details>
        </div>
        <div className={css.shortcuts}>
          <button
            onClick={() => {
              dismiss()
              open({ mode: 'listen' })
            }}
          >
            我想聊聊
          </button>
          <Link to="/today/mood" state={{ fromAgent: managed }} onClick={() => dismiss()}>
            写情绪日记
          </Link>
          <Link to="/agent/day?recover=1" onClick={() => dismiss()}>
            预览减量
          </Link>
          <button onClick={() => patch({ lastPrompt: { ...last, handled: true } })}>
            安静一会儿
          </button>
          <button onClick={() => dismiss(true)}>今天别提醒</button>
        </div>
      </section>
    )
  const index = option.key === key ? option.index % offer.actions.length : 0
  const action = offer.actions[index]!
  return (
    <section className={css.nudge} aria-label="杉团关怀">
      <div>
        <BellRing size={18} />
        <div className={css.caption}>
          <small>{offer.reason}</small>
          <b>
            要{action.title} {action.minutes} 分钟吗？
          </b>
          {offer.basis && (
            <details>
              <summary>为什么这样建议？</summary>
              <small>{offer.basis}</small>
            </details>
          )}
          {offer.scene && (
            <div className={css.shortcuts}>
              {offer.scene === 'morning' && (
                <>
                  <Link to="/today?morning=1" onClick={() => dismiss()}>
                    晨间自评
                  </Link>
                  <Link to="/sleep" onClick={() => dismiss()}>
                    补记睡眠
                  </Link>
                </>
              )}
              {offer.scene === 'study' && (
                <Link to="/study/stretch" state={{ from: pathname }} onClick={() => dismiss()}>
                  肩颈放松
                </Link>
              )}
              {offer.scene === 'tired' && (
                <>
                  <Link to="/agent/day?recover=1" onClick={() => dismiss()}>
                    预览减量
                  </Link>
                  <button
                    onClick={() => {
                      dismiss()
                      open({ mode: 'listen' })
                    }}
                  >
                    只聊聊
                  </button>
                </>
              )}
              {offer.scene === 'movement' && (
                <>
                  <Link to="/move" state={{ panel: 'trends' }} onClick={() => dismiss()}>
                    补记运动
                  </Link>
                  <Link to="/move/routes" onClick={() => dismiss()}>
                    校园路线
                  </Link>
                </>
              )}
              <button onClick={() => patch({ lastPrompt: { ...last, handled: true } })}>
                {offer.scene === 'tired' ? '保持原计划' : '跳过这次'}
              </button>
            </div>
          )}
        </div>
      </div>
      <div className={css.actions}>
        <button
          onClick={() => {
            dismiss()
            respond('核对建议', { type: 'timer', value: action })
            if (!managed) open({ mode: 'agent' })
          }}
        >
          好的
        </button>
        <button
          onClick={() =>
            patch({ ...response('later'), deferUntil: now + 10 * 60000, lastPrompt: undefined })
          }
        >
          稍后 10 分钟
        </button>
        {offer.actions.length > 1 && (
          <button onClick={() => change({ key, index: index + 1 })}>换个建议</button>
        )}
        <button onClick={() => dismiss(true)}>今天别提醒</button>
      </div>
    </section>
  )
}
