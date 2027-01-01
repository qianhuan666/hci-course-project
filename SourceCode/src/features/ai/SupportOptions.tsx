import { CampusBreak } from '../campus/CampusBreak'
import { carePreferences } from '../../domain/carePreferences'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useNow, useApp } from '../../app/state'
import { useAgent } from './AgentState'
import { useAssistant } from './Assistant'
import type { Support } from './agentTools'
import { dayKey } from '../../domain/time'
import { available, emptyTable } from '../../domain/timetable'
import { activePath } from '../../domain/selectors'
import css from './Agent.module.css'

const options = {
  break: { title: '离屏短休', minutes: 5 },
  nap: { title: '午休', minutes: 15 },
  walk: { title: '轻松步行', minutes: 10 },
}
export function SupportOptions({ need, close }: { need: Support; close?: () => void }) {
  const { state, minutes } = useApp()
  const now = useNow()
  const { respond, append, quietSupport } = useAgent()
  const { open } = useAssistant()
  const listen = () => open({ mode: 'listen', onQuiet: quietSupport })
  const path = activePath(state)
  const fromAgent = useLocation().pathname === '/agent'
  const gap = available(state.timetable ?? emptyTable(dayKey(now)), now, minutes)
  const [other, swap] = useState(false)
  const keys: (keyof typeof options)[] =
    need === 'move' ? ['walk', 'break'] : need === 'sleep' ? ['nap', 'break'] : ['break', 'nap']
  const pref = carePreferences(state, now)
  const allowed = keys.filter((k) =>
    k === 'walk' ? !pref.skipWalk : k === 'nap' ? !pref.skipNap : !pref.skipBreak,
  )
  const kind = allowed[other ? 1 : 0] ?? allowed[0] ?? 'break'
  const choice = options[kind]
  const duration = allowed.length ? Math.min(choice.minutes, gap.minutes ?? Infinity) : 0
  const chat = need === 'listen' || need === 'mood'
  const campusOnly = need === 'play' || need === 'seated'
  return (
    <section className={css.form} aria-label="可选健康行动">
      {!chat && path && (
        <Link to={path} onClick={close}>
          回到当前任务
        </Link>
      )}
      <div className={css.row}>
        {campusOnly ? null : chat ? (
          <button onClick={listen}>我想聊聊</button>
        ) : (
          <>
            {need === 'shoulder' || need === 'move' ? (
              <Link
                className="button"
                to="/study/stretch"
                state={fromAgent ? { from: '/agent' } : undefined}
                onClick={close}
              >
                肩颈放松
              </Link>
            ) : null}
            {!path && !gap.inClass && duration > 0 && (
              <button
                onClick={() =>
                  respond('核对' + choice.title, {
                    type: 'timer',
                    value: { kind, minutes: duration, title: choice.title },
                  })
                }
              >
                {choice.title} {duration} 分钟
              </button>
            )}
            {!path && !gap.inClass && duration > 0 && allowed.length > 1 && (
              <button className="secondary" onClick={() => swap(!other)}>
                换一个
              </button>
            )}
            {need === 'rest' && !path && (
              <>
                <Link to="/agent/day?recover=1" onClick={close}>
                  预览减量
                </Link>
                <button className="secondary" onClick={listen}>
                  只聊聊
                </button>
              </>
            )}
            {need === 'sleep' && (
              <Link to="/sleep" onClick={close}>
                补记睡眠
              </Link>
            )}
          </>
        )}
        {chat && (
          <>
            <Link to="/today/mood" state={{ fromAgent }} onClick={close}>
              写情绪日记
            </Link>
            <button className="secondary" onClick={quietSupport}>
              安静一会儿
            </button>
          </>
        )}
        {need === 'mood' && !path && (
          <>
            <Link to="/agent/day?recover=1" onClick={close}>
              预览减量
            </Link>
          </>
        )}
        <button
          className={css.link}
          onClick={() => append('暂时不用', '好，这段时间留给你。没有创建任务。')}
        >
          暂时不用
        </button>
      </div>
      <CampusBreak need={need} close={close} />
      {chat && <small>日记需自行保存。倾听页只在你选择发送时分享该段文字。</small>}
      {!chat && pref.enabled && pref.reason && <small>{pref.reason}</small>}
      {!chat && !campusOnly && (
        <small>
          {path
            ? '保留当前计时，切换页面不会结束它。'
            : !allowed.length
              ? '暂时不推荐计时，可以按自己的节奏休息。'
              : gap.inClass || duration <= 0
                ? '正在上课或准备出发，不安排新计时。'
                : '点击计时建议后还可以修改时长。'}
        </small>
      )}
    </section>
  )
}
