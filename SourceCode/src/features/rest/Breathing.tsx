import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { LakeView } from '../../ui/RestScene'
import { Fullscreen } from '../../ui/Fullscreen'
import { SoundEntry } from './SoundPlayer'
import { AvatarSlot } from '../../ui/common'
import { Wind, ArrowLeft, Volume2 } from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { currentActivity, currentStudy, prefersQuiet } from '../../domain/selectors'
import { ActivityFeedback, BeforeFeeling } from '../../ui/Feedback'
import { CampusHeader } from '../../ui/Campus'
import { Ongoing } from '../../ui/common'
import { enableChime, playChime } from '../../ui/Session'
import campus from '../../ui/Campus.module.css'
import styles from './Breathing.module.css'

const rhythms = [
  { inhale: 2, exhale: 3 },
  { inhale: 3, exhale: 4 },
  { inhale: 4, exhale: 5 },
]
const cues = ['图形', '文字', '声音'] as const
type Cue = (typeof cues)[number]
type Segment = { start: number; end: number }
type Round = { start: number; trial: boolean; paused?: number; completed: Segment[] }
export function Breathing({
  onReturn,
  inline = false,
}: { inline?: boolean; onReturn?: (completed: boolean) => void } = {}) {
  const { state, services, place, send } = useApp()
  const now = useNow()
  const navigate = useNavigate()
  const [before, setBefore] = useState<string>()
  const origin = useLocation().state
  const study = currentStudy(state)
  const fromStudy = study && origin?.studyId === study.id
  const source = origin?.fromAgent ? '/agent' : origin?.fromMood ? '/today/mood' : undefined
  const [savedId, markSaved] = useState<string>()
  const saved = state.activities.find((a) => a.id === savedId)
  const [hidden, hide] = useState(false)
  const back = fromStudy
    ? '/study/' + study.id
    : origin?.windDown
      ? '/wind-down'
      : (source ?? '/rest')
  const running = state.runtime.activeRef?.kind === 'study'
  const quiet =
    !!onReturn || prefersQuiet(state, place, now) || (state.windDowns[0]?.quietUntil ?? 0) > now
  const reduced =
    state.preferences.reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [pace, setPace] = useState(1)
  const [cue, setCue] = useState<Cue>(() => (reduced || onReturn ? '文字' : '图形'))
  const [round, setRound] = useState<Round>()
  const { inhale, exhale } = rhythms[pace]!
  const duration = inhale + exhale
  const time = round ? Math.max(0, Math.floor(((round.paused ?? now) - round.start) / 1000)) : 0
  const target = round?.trial ? 1 : 5
  const prior =
    round?.completed.reduce((n, span) => n + (span.end - span.start) / (duration * 1000), 0) ?? 0
  const cycles = Math.min(target, prior + Math.floor(time / duration))
  const done = !!round && cycles === target
  function completedSpans() {
    if (!round) return []
    if (cycles === prior) return round.completed
    return [
      ...round.completed,
      { start: round.start, end: round.start + (cycles - prior) * duration * 1000 },
    ]
  }
  const paused = !!round?.paused && !done
  const playing = !!round && !done && !paused
  const current = time % duration
  const incoming = current < inhale
  const left = (incoming ? inhale : duration) - current
  const phase = incoming ? '吸气' : '呼气'
  const actualCue = cue === '声音' && quiet ? '文字' : cue
  const sound = actualCue === '声音'
  const clock = services.clock
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    if (!playing) return
    const hide = () => {
      if (document.hidden) setRound((old) => old && { ...old, paused: clock.now() })
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [clock, playing])
  useEffect(() => {
    if (playing && sound) playChime(incoming ? 660 : 440)
  }, [playing, sound, incoming, cycles])
  function start(trial: boolean, completed: Segment[] = []) {
    window.scrollTo(0, 0)
    if (sound) enableChime()
    if (running && study) send({ type: 'pauseStudy', studyId: study.id })
    if (trial) setBefore(undefined)
    markSaved(undefined)
    hide(false)
    setRound({ start: clock.now(), completed, trial })
  }
  const label = !round
    ? '准备好了吗？'
    : done
      ? round.trial
        ? '试练结束'
        : '练习完成'
      : paused
        ? '已暂停'
        : phase
  const settings = (
    <>
      {' '}
      <b>呼吸节奏</b>
      <div className={styles.tabs} role="group" aria-label="呼吸节奏选择">
        {rhythms.map((r, i) => (
          <button
            key={i}
            aria-pressed={i === pace}
            onClick={() => {
              if (i !== pace) {
                setRound(undefined)
                setPace(i)
              }
            }}
          >
            吸 {r.inhale} 秒<br />呼 {r.exhale} 秒
          </button>
        ))}
      </div>
      <small>更换节奏会结束当前轮次，请先试一个新周期。</small>
      <b>提示方式</b>
      <div className={styles.tabs} role="group" aria-label="提示方式">
        {cues.map((v) => (
          <button
            key={v}
            disabled={v === '声音' && quiet}
            aria-pressed={v === actualCue}
            onClick={() => {
              if (v === '声音') enableChime()
              setCue(v)
            }}
          >
            {v === '声音' && <Volume2 size={16} />}
            {v}
          </button>
        ))}
      </div>
      <p>
        {quiet
          ? '当前为静音场景，仅提供图形和文字。'
          : sound
            ? '吸气高音，呼气低音。若浏览器未播放声音，请跟随文字。'
            : actualCue === '图形'
              ? '圆环扩大时吸气，缩小时呼气。'
              : '按文字提示自然呼吸，不需要跟上每一秒。'}
      </p>
    </>
  )
  if (round && !done && !currentActivity(state))
    return (
      <section data-focus className={styles.stage} aria-label="呼吸节奏">
        <LakeView period="night" />
        <div className={styles.bar}>
          {onReturn ? (
            <button onClick={() => onReturn(false)}>退出引导</button>
          ) : (
            <Link to={back}>
              <ArrowLeft size={16} />
              退出引导
            </Link>
          )}
          <Fullscreen />
        </div>
        <div className={styles.guide}>
          <div className={styles.words}>
            <span>跟着我呼吸</span>
            <strong aria-live="polite">{label}</strong>
            <span role="timer">{playing ? left + ' 秒' : '准备好再继续'}</span>
            <small>
              {round.trial
                ? '试练 · 1 个周期'
                : '本轮 ' + (cycles + 1) + ' / ' + target + ' 个周期'}
            </small>
          </div>
          <div
            className={styles.orb}
            data-visual={actualCue === '图形' && !reduced && playing}
            data-phase={phase}
            key={round.start}
            style={{ '--in': inhale + 's', '--out': exhale + 's' } as React.CSSProperties}
          >
            <div>
              <AvatarSlot pose="sleepPrep" />
            </div>
          </div>
        </div>
        <div className={styles.dock}>
          <SoundEntry compact />
          {paused ? (
            <button onClick={() => start(round.trial, completedSpans())}>从新周期继续</button>
          ) : (
            <button onClick={() => setRound({ ...round, paused: clock.now() })}>暂停练习</button>
          )}
          <button onClick={() => setRound(undefined)}>停止练习</button>
        </div>
        <details className={styles.drawer}>
          <summary>调整呼吸节奏</summary>
          <div className={styles.controls}>{settings}</div>
        </details>
      </section>
    )
  return (
    <div className={inline ? styles.inline : campus.page}>
      {!inline && <CampusHeader title="呼吸引导" now={now} />}
      {currentActivity(state) ? (
        <>
          <p>请先结束正在计时的活动。</p>
          <Ongoing />
        </>
      ) : (
        <>
          {!inline && (
            <div className={styles.banner}>
              <LakeView period="night" />
              <Wind size={20} /> 月牙湖 · {label}
            </div>
          )}
          {!onReturn && !round && (
            <Link to="/rest/breathe?scene=snow" state={origin}>
              雪境呼吸 · 去湖畔放松 →
            </Link>
          )}
          <section className={styles.controls}>
            {inline && done && <strong role="status">{label}</strong>}
            {!onReturn && done && round?.trial && (
              <BeforeFeeling value={before} onChange={setBefore} />
            )}
            {!study &&
              !onReturn &&
              done &&
              !round?.trial &&
              (!savedId ? (
                <>
                  <p>完成 5 个周期，共 {duration * 5} 秒。可以直接返回，或保存后选填感受。</p>
                  <button
                    onClick={() => {
                      const id = send({
                        type: 'confirmBreathing',
                        spans: completedSpans(),
                        place,
                        before,
                      })
                      markSaved('a-' + id)
                    }}
                  >
                    记录本次呼吸练习
                  </button>
                </>
              ) : saved ? (
                hidden ? (
                  <small>已记录本次练习</small>
                ) : (
                  <ActivityFeedback activity={saved} dismiss={() => hide(true)} />
                )
              ) : (
                <p role="alert">未能保存，请检查是否已有重叠记录。</p>
              ))}
            {study && done && !round?.trial && (
              <>
                <p>
                  已完成 5 个周期，共 {duration * 5} 秒。
                  {state.runtime.openBreakId
                    ? '将并入这次学习间歇，不重复计次。'
                    : '确认后计入一次学习间歇。'}
                </p>
                <button
                  onClick={() => {
                    const id = send({
                      type: 'confirmBreathing',
                      studyId: study.id,
                      spans: completedSpans(),
                      place,
                      before,
                    })
                    navigate('/study/' + study.id, {
                      replace: true,
                      state: { feedbackId: 'a-' + id },
                    })
                  }}
                >
                  确认记录并返回学习
                </button>
              </>
            )}
            <div className="row">
              {!round ? (
                <button onClick={() => start(true)}>试一个周期</button>
              ) : (
                <button
                  className={study && !round.trial ? 'secondary' : undefined}
                  onClick={() => {
                    if (!round.trial) setBefore(undefined)
                    start(false)
                  }}
                >
                  {round.trial ? '继续练习 5 个周期' : '再练一轮'}
                </button>
              )}
              {onReturn ? (
                <button className="secondary" onClick={() => onReturn(done && !round?.trial)}>
                  {done && !round?.trial ? '完成并返回' : '退出引导'}
                </button>
              ) : (
                !(study && done && !round?.trial) && (
                  <Link to={back}>{done && !round?.trial ? '完成并返回' : '退出引导'}</Link>
                )
              )}
            </div>
            {study && !round && (
              <p>
                {running && '开始试练会暂停学习。'}正式完成 5
                个周期后可确认记录为学习间歇，试练或中途退出不计入。
              </p>
            )}
            {study && !running && (
              <Link to={'/study/' + study.id}>
                {done && !round?.trial && '不记录，'}返回学习任务 · {study.title}
              </Link>
            )}
            {done && round?.trial && <p>这个节奏舒服吗？可以继续，也可以换个节奏再试。</p>}
            {settings}
            <SoundEntry compact />{' '}
          </section>
        </>
      )}
      {inline ? null : onReturn ? (
        <button className="secondary" onClick={() => onReturn(done && !round?.trial)}>
          <ArrowLeft size={16} />
          返回放松流程
        </button>
      ) : (
        <Link to={back}>
          <ArrowLeft size={16} />{' '}
          {fromStudy
            ? '返回学习'
            : source === '/agent'
              ? '返回 AI 杉团'
              : source
                ? '返回情绪日历'
                : back === '/rest'
                  ? '返回休息'
                  : '返回睡前收尾'}
        </Link>
      )}
    </div>
  )
}
