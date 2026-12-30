import { useAssistant } from '../ai/Assistant'
import { available } from '../../domain/timetable'
import { contextualAdvice, carePriority } from '../../domain/selectors/health'
import type { WeatherSnapshot } from '../../domain/weather'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Sun, Moon, Clock3, RefreshCw, Timer, X } from 'lucide-react'
import { useApp } from '../../app/state'
import {
  activePath,
  type dailySummary,
  currentActivity,
  currentStudy,
  selectAvatarView,
  studySeconds,
} from '../../domain/selectors'
import type { Snapshot, Suggestion } from '../../domain/model'
import { places } from '../../domain/model'
import { dayKey, dayTitle, timeOf, timerText, elapsed } from '../../domain/time'
import { labels, placeNames } from '../../ui/common'
import { restRemaining } from '../../ui/Session'
import { useLaunch } from '../../ui/useLaunch'
import { feelings, SwitchNote } from '../../ui/Feedback'
import { QuietPreference } from '../../ui/QuietPreference'
import campus from '../../ui/Campus.module.css'
import styles from './Today.module.css'
import { DailyOverview } from './Overview'

type Prompt = { title: string; message: string; cta: string; to: string }
function priorityPrompt(state: Snapshot, now: number): Prompt | undefined {
  const path = activePath(state)
  const activity = currentActivity(state)
  const study = currentStudy(state)
  const view = selectAvatarView(state, now)
  if (path && activity) {
    const seconds = elapsed(activity.runningSpans, now)
    if (activity.kind === 'nap' && restRemaining(activity, now) <= 0)
      return {
        title: '午休时间到了',
        message: '起来了吗？核对实际休息时长再保存。',
        cta: '返回活动',
        to: path,
      }
    if (activity.kind === 'break' && activity.plannedSec !== null && seconds >= activity.plannedSec)
      return {
        title: '离屏短休已到点',
        message: '回去确认休息记录，或再休息一分钟。',
        cta: '返回活动',
        to: path,
      }
    return {
      title: labels[activity.kind] + (activity.status === 'paused' ? '已暂停' : '中'),
      message: '已计时 ' + timerText(seconds),
      cta: '返回活动',
      to: path,
    }
  }
  if (path && study) {
    const running = state.runtime.activeRef?.kind === 'study'
    const due = running && !view.muted && view.reminder === 'due'
    return {
      title: due ? '有空时，歇一会儿' : (running ? '学习中 · ' : '已暂停 · ') + study.title,
      message: due
        ? '已学习 ' + Math.floor(studySeconds(state, study, now) / 60) + ' 分钟，做完这题再休息吧。'
        : study.note || '本次学习 ' + timerText(studySeconds(state, study, now)),
      cta: '返回学习',
      to: path,
    }
  }
  const last = state.windDowns[0]
  if (view.muted && last)
    return {
      title: '今晚，好好休息',
      message: '提醒已静音至 ' + timeOf(last.quietUntil) + '，醒来再补记作息。',
      cta: '记录睡眠',
      to: '/sleep',
    }
  if (carePriority(state, now) === 'night')
    return {
      title: '到睡前收尾时间了',
      message: state.preferences.closeTime + ' · 记下今天的进度，留给明天。',
      cta: '睡前收尾',
      to: '/wind-down',
    }
}

type Kind = Suggestion['kind']
export function Hero({ now, summary }: { now: number; summary: ReturnType<typeof dailySummary> }) {
  const answer = summary.feedback?.answer
  const { state, place, choosePlace, send, minutes, chooseMinutes, choice, setChoice } = useApp()
  const { open } = useAssistant()
  const launch = useLaunch()
  const navigate = useNavigate()
  const [shown, setShown] = useState(false)
  const basis = useRef<HTMLDivElement>(null)
  const [timeError, setTimeError] = useState(false)
  useEffect(() => {
    if (shown) basis.current?.scrollIntoView?.({ block: 'nearest' })
  }, [shown])
  const [carry, setCarry] = useState<string>()
  const priority = priorityPrompt(state, now)
  const [weather, setWeather] = useState<WeatherSnapshot>()
  const gap = state.timetable && available(state.timetable, now, minutes)
  const budget = gap?.minutes === undefined ? minutes : Math.min(minutes ?? 5, gap.minutes)
  const { options, key, reason, next, quiet, hour, recent, missing, energy, tense } =
    contextualAdvice(state, now, place, budget, summary, weather)
  const current = choice?.key === key ? choice : undefined
  const offset = current?.offset ?? 0
  const override = !!current?.inconvenient || offset > 0
  const kind = options[offset] ?? options[0]!
  const duration = Math.min(budget ?? 5, kind === 'break' ? 3 : kind === 'walk' ? 10 : 5)
  const pause = state.preferences.homeAdvicePause
  const dismissed = pause === dayKey(now)
  const postponed = dismissed || (typeof pause === 'number' && now < pause)
  const greeting = hour < 6 ? '夜深了' : hour < 12 ? '上午好' : hour < 18 ? '下午好' : '晚上好'
  const prompts: Record<Kind, Prompt> = {
    break: {
      title: answer === '眼睛累' ? '让眼睛休息一会儿' : '给自己一点空闲',
      message:
        (energy && energy <= 2 && !answer && !tense && !override ? '早上你说有点困。' : '') +
        '放下屏幕，歇 ' +
        duration +
        ' 分钟再回来。',
      cta: '离屏短休',
      to: '/break',
    },
    other: {
      title: '起来活动一下吧',
      message: '选一项室内运动，活动 ' + duration + ' 分钟。',
      cta: '去运动',
      to: '/move',
    },
    walk: {
      title: answer === '状态不错' ? '状态不错呀！' : greeting + '，今天怎么样？',
      message:
        place === 'library'
          ? '轻声走到室外，散步 ' + duration + ' 分钟。'
          : '去水杉林下走 ' + duration + ' 分钟吧。',
      cta: '去走走',
      to: '/move',
    },
    night: {
      title: greeting + '，准备休息了吗？',
      message: '留一句进度，明天再接着来。',
      cta: '睡前收尾',
      to: '/wind-down',
    },
  }
  const showAdvice = budget !== 0 && !priority && !recent && state.preferences.showHomeAdvice
  const prompt = priority ?? (showAdvice ? prompts[kind] : undefined)
  const hidden = showAdvice && postponed
  const status = answer
    ? answer === '身体疲惫' || answer === '眼睛累'
      ? '想轻松一点吗？'
      : '今天感觉' + answer
    : summary.morning?.energy
      ? '晨间精力 ' + summary.morning.energy + ' / 5'
      : summary.sleep.length
        ? '昨晚睡了' +
          Math.floor(summary.sleepSec / 3600) +
          '小时' +
          Math.floor((summary.sleepSec % 3600) / 60) +
          '分'
        : summary.breakCount
          ? '已确认 ' + summary.breakCount + ' 次学习间歇'
          : summary.moveSec
            ? '今天已活动 ' + timerText(summary.moveSec)
            : '你现在感觉怎么样？'
  const title = hidden
    ? dismissed
      ? '按自己的节奏来'
      : '稍后再提醒你'
    : showAdvice && next && !override
      ? '这次，换个方式吧'
      : (prompt?.title ?? greeting + '，' + status)
  const view = selectAvatarView(state, now)
  const night = view.muted || view.activity === 'nap' || hour >= 20 || hour < 6
  const record = (choice: Suggestion['choice']) => send({ type: 'suggestion', kind, place, choice })
  function accept() {
    const suggestionId = record('accept')
    if (kind === 'break') {
      launch('break', duration, carry === answer ? carry : undefined, { suggestionId })
    } else
      navigate(prompts[kind].to, {
        state: { suggestionId, suggestedKind: kind, minutes: duration, place, override },
      })
  }
  const replace = (inconvenient = false) => {
    record(inconvenient ? 'inconvenient' : 'replace')
    setChoice({ key, offset: (offset + 1) % options.length, inconvenient })
  }
  const wait = (action: 'dismiss' | 'later') => {
    record(action)
    setShown(false)
  }
  return (
    <>
      <section
        className={styles.intro}
        data-night={night}
        data-scene="garden"
        aria-label="当前状态"
      >
        <span className={campus.chip}>
          {night ? <Moon size={16} /> : <Sun size={16} />}{' '}
          <span className={campus.mobileDate}>{dayTitle(now).replace('星期', ' · 周')} · </span>
          南理工 · 和平园
        </span>
        <h2>{title}</h2>
        <DailyOverview now={now} summary={summary} onWeather={setWeather} />
        {prompt && (
          <div className={styles.prompt}>
            <p>
              {showAdvice && !hidden && <b>杉团建议 · </b>}
              {hidden
                ? dismissed
                  ? '今天已收起建议，可随时恢复。'
                  : timeOf(Number(pause)) + ' 后重新推荐。'
                : prompt.message}
              {showAdvice &&
                !hidden &&
                !override &&
                (answer === '身体疲惫' || answer === '眼睛累') && (
                  <small className={styles.logHint}>
                    <Link to="/agent/day?recover=1">预览减量</Link>
                  </small>
                )}
              {showAdvice && !hidden && tense && !override && kind === 'break' && (
                <small className={styles.logHint}>
                  <button className={styles.reason} onClick={() => open({ mode: 'listen' })}>
                    我想聊聊
                  </button>{' '}
                  <Link to="/rest?panel=breath">呼吸放松</Link>{' '}
                  <Link to="/agent/day?recover=1">预览减量</Link>
                </small>
              )}
              {showAdvice && !hidden && missing && kind === 'walk' && (
                <small className={styles.logHint}>
                  这几天有散步或运动吗？
                  <Link to="/move" state={{ panel: 'trends' }}>
                    补记步行
                  </Link>{' '}
                  <Link to="/move/routes">校园路线</Link>
                </small>
              )}
            </p>
            <div className={styles.actions}>
              {hidden ? (
                <button
                  className={styles.cta}
                  onClick={() =>
                    send({ type: 'preferences', patch: { homeAdvicePause: undefined } })
                  }
                >
                  恢复建议
                </button>
              ) : showAdvice ? (
                <button className={styles.cta} onClick={accept}>
                  {prompt.cta}
                  <ArrowRight size={17} />
                </button>
              ) : (
                <Link className={styles.cta} to={prompt.to}>
                  {prompt.cta}
                  <ArrowRight size={17} />
                </Link>
              )}
              {showAdvice && !hidden && (
                <button
                  className={styles.reason}
                  aria-expanded={shown}
                  onClick={() => setShown(!shown)}
                >
                  为什么推荐
                </button>
              )}
            </div>
          </div>
        )}
      </section>
      {showAdvice && !hidden && (
        <section className={styles.suggestions} aria-label="调整建议">
          <div className={styles.toolbar}>
            <button aria-expanded={shown} onClick={() => setShown(!shown)}>
              <Timer size={16} />
              {minutes ? minutes + ' 分钟' : '可用时间'}
            </button>
            <button onClick={() => replace()}>
              <RefreshCw size={15} />
              换一个
            </button>
            <button title="10 分钟后重新推荐" onClick={() => wait('later')}>
              <Clock3 size={15} />
              稍后
            </button>
            <button onClick={() => wait('dismiss')}>
              <X size={16} />
              这次不需要
            </button>
          </div>
          {shown && (
            <div className={styles.basis} ref={basis}>
              <p role="status">
                {override
                  ? (current?.inconvenient ? '这里不方便，已替换本次建议。' : '已换一项活动。') +
                    '其他场景和长期偏好不变。'
                  : reason}
                {gap?.next && gap.leave !== undefined && dayKey(now) === dayKey(gap.leave) && (
                  <> 已预留去上课的时间，{timeOf(gap.leave)} 前出发。</>
                )}
              </p>
              <div className={styles.inputs}>
                <label>
                  当前地点
                  <select
                    value={place ?? ''}
                    onChange={(e) => choosePlace(places.find((p) => p === e.target.value))}
                  >
                    <option value="">未选择</option>
                    {places.map((p) => (
                      <option key={p} value={p}>
                        {placeNames[p]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  可用时间（分钟）
                  <input
                    type="number"
                    min="1"
                    max="180"
                    inputMode="numeric"
                    placeholder="不限"
                    value={minutes ?? ''}
                    onChange={(e) => {
                      const n = e.target.valueAsNumber
                      const invalid = !!e.target.value && (!Number.isInteger(n) || n < 1 || n > 180)
                      setTimeError(invalid)
                      if (!invalid) chooseMinutes(e.target.value ? n : undefined)
                    }}
                  />
                </label>
                <label>
                  今日感受
                  <select
                    value={answer ?? ''}
                    onChange={(e) =>
                      send({ type: 'checkIn', phase: 'daily', answer: e.target.value || null })
                    }
                  >
                    <option value="">未填写</option>
                    {feelings.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
              </div>
              {timeError && (
                <p role="alert">
                  请输入 1 到 180 之间的整数，或清空时间限制。当前建议仍按原时间计算。
                </p>
              )}
              <p>
                {place ? placeNames[place] : '未选地点'} ·{' '}
                {minutes ? '可用 ' + minutes + ' 分钟' : '时长不限'} · {answer || '未填感受'}
                {quiet ? ' · 安静优先' : ''}
              </p>
              {place && <QuietPreference place={place} />}
              {next && !override && <SwitchNote place={place} />}
              <div className={styles.adjust}>
                <button onClick={() => replace(true)}>这里不方便</button>
                <button
                  onClick={() => {
                    chooseMinutes()
                    setTimeError(false)
                    setChoice(undefined)
                    if (next)
                      send({ type: 'tryAnother', activityId: next.activity.id, enabled: false })
                    if (place) {
                      send({ type: 'quietTrial', place, action: 'restore' })
                      send({
                        type: 'preferences',
                        patch: {
                          quietPlaces: state.preferences.quietPlaces.filter((p) => p !== place),
                        },
                      })
                    }
                  }}
                >
                  恢复默认
                </button>
              </div>
            </div>
          )}
          {kind === 'break' && answer && (
            <label className={styles.carry}>
              <input
                type="checkbox"
                checked={carry === answer}
                onChange={(e) => setCarry(e.target.checked ? answer : undefined)}
              />
              将「{answer}」记为这次短休前的感受
            </label>
          )}
        </section>
      )}
    </>
  )
}
