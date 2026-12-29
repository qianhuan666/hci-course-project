import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { Send } from 'lucide-react'
import { useApp, useNow } from '../../app/state'
import { currentActivity, walkIssue, activePath } from '../../domain/selectors'
import { campusTime, localInput } from '../../domain/time'
import { ConfirmButton } from '../../ui/common'
import { useAgent } from './AgentState'
import { useAssistant } from './Assistant'
import { SupportOptions } from './SupportOptions'
import { ActionCard } from './ActionCard'
import { Candidates } from './AgentControls'
import { sportSchema, sports, type SportDraft } from './agentTools'
import css from './Agent.module.css'
import campus from '../../ui/Campus.module.css'

function SportCard({ value, close }: { value: SportDraft; close?: () => void }) {
  const { state, place, saveSport } = useApp()
  const { edit, tell, track, profile } = useAgent()
  const locked = useRef(false)
  const now = useNow()
  const end = campusTime(value.end)
  const start = end - value.minutes * 60000
  const valid = sportSchema.safeParse(value)
  const issue = !valid.success
    ? '请核对结束时间和时长（1 至 1440 分钟）。'
    : currentActivity(state)
      ? '请先结束当前活动。'
      : walkIssue(state, start, end, now)
  const suggest = profile.permission === 'suggest'
  function change(patch: Partial<SportDraft>) {
    edit({ type: 'sport', value: { ...value, ...patch } })
  }
  function save() {
    if (locked.current || issue || suggest || !valid.success) return
    locked.current = true
    const { kind, name } = valid.data
    const id = saveSport(
      kind === 'walk'
        ? { type: 'logWalk', start, end, place }
        : { type: 'logSport', kind, name, start, end, place },
    )
    if (!id) {
      locked.current = false
      tell('补记失败，请检查时间冲突和本机存储。草稿已保留。')
      return
    }
    track(id)
    edit(undefined)
    tell('已补记到运动记录。')
  }
  return (
    <section className={css.form} aria-label="核对运动补记">
      <h3>核对运动补记</h3>
      <small>按刚结束推算，可手动修改。仅写入一条运动记录，不启动计时。</small>
      <div className={css.pair}>
        <label>
          运动类型
          <select
            value={value.kind}
            onChange={(e) => {
              const kind = e.target.value as SportDraft['kind']
              change({ kind, name: sports[kind] })
            }}
          >
            {Object.entries(sports).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          运动时长（分钟）
          <input
            type="number"
            inputMode="numeric"
            value={value.minutes || ''}
            min="1"
            max="1440"
            onChange={(e) => change({ minutes: Number(e.target.value) })}
          />
        </label>
      </div>
      {value.kind !== 'walk' && (
        <label>
          项目名称
          <input
            maxLength={60}
            value={value.name}
            onChange={(e) => change({ name: e.target.value })}
          />
        </label>
      )}
      <label>
        结束时间
        <input
          type="datetime-local"
          max={localInput(now)}
          value={value.end}
          onChange={(e) => change({ end: e.target.value })}
        />
      </label>
      {issue ? (
        <p role="alert">{issue}</p>
      ) : (
        <b>
          {localInput(start).replace('T', ' ')} 至 {value.end.replace('T', ' ')}
        </b>
      )}
      {suggest && <small>当前仅提供建议，请前往运动页手动补记。</small>}
      <div className={css.row}>
        <button disabled={!!issue || suggest} onClick={save}>
          确认补记
        </button>
        <button className="secondary" onClick={() => edit(undefined)}>
          取消
        </button>
        <Link to={activePath(state) ?? '/move'} onClick={close}>
          {activePath(state) ? '返回计时' : '运动页'}
        </Link>
      </div>
    </section>
  )
}
function Receipt({ close }: { close?: () => void }) {
  const { record, track, tell, profile } = useAgent()
  const { state, send } = useApp()
  const row = state.activities.find((a) => a.id === record)
  if (!row) return null
  return (
    <section className={css.form}>
      <b>
        {row.name || '运动'} · {(row.actualSec ?? 0) / 60} 分钟
      </b>
      <div className={css.row}>
        <Link to={'/records/' + row.id} onClick={close}>
          查看或修改
        </Link>
        {row.revision === 1 && profile.permission === 'confirm' ? (
          <ConfirmButton
            label="撤销补记"
            message="删除刚刚补记的这一条运动记录？"
            confirm={() => {
              send({ type: 'deleteRecord', kind: 'activity', id: row.id })
              track(undefined)
              tell('已撤销补记。')
            }}
          />
        ) : (
          row.revision > 1 && <small>已手动修改，请在记录中管理。</small>
        )}
      </div>
    </section>
  )
}
export function ResumeAgent() {
  const { draft, record, steps } = useAgent()
  const { state } = useApp()
  const { open } = useAssistant()
  if (!draft && !steps && !state.activities.some((a) => a.id === record)) return null
  return (
    <button className="secondary" onClick={() => open({ mode: 'agent' })}>
      {draft || steps ? '继续核对杉团草稿' : '查看杉团补记'}
    </button>
  )
}
export function AgentChat({
  close,
  back,
  plan,
}: {
  close?: () => void
  back?: () => void
  plan?: () => void
}) {
  const agent = useAgent()
  const { turns, notice, draft, edit, submit, text, write, steps, sharing, provider, busy } = agent
  const { open, clearTurns } = useAssistant()
  const last = turns.at(-1)
  return (
    <div className={close ? campus.page + ' ' + css.modal : css.stack}>
      <div className={css.line}>
        <h2>和杉团说</h2>
        {last || sharing ? (
          <button
            className={css.link}
            onClick={() => {
              agent.clearConversation()
              clearTurns()
            }}
          >
            清空本次对话
          </button>
        ) : (
          <small>
            本机优先 · {agent.profile.permission === 'confirm' ? '确认后执行' : '仅建议'}
          </small>
        )}
      </div>
      {turns.length > 1 && (
        <details>
          <summary>前面的对话（{turns.length - 1}）</summary>
          {turns.slice(0, -1).map((t, i) => (
            <article key={i}>
              <b>{t.user}</b>
              <p>{t.answer}</p>
            </article>
          ))}
        </details>
      )}
      {last && (
        <div aria-live="polite" className={css.exchange}>
          <small>你 · {last.user}</small>
          <p>{last.answer}</p>
        </div>
      )}
      {last?.need && !draft && !steps && !sharing && (
        <SupportOptions key={turns.length + last.user} need={last.need} close={close} />
      )}
      {agent.dayRequest && (
        <Link
          className="button"
          onClick={close}
          to={agent.dayRequest.page === 'review' ? '/agent/review' : '/agent/day?chat=1'}
        >
          {agent.dayRequest.page === 'review'
            ? '查看每日复盘'
            : agent.dayRequest.page === 'shift'
              ? '对照调整方案'
              : '规划今天'}
        </Link>
      )}
      {notice && <div role="status">{notice}</div>}
      {draft?.type === 'sport' && <SportCard value={draft.value} close={close} />}
      {draft?.type === 'memory' && <Candidates />}
      {draft?.type === 'timer' && (
        <ActionCard
          action={draft.value}
          changeDraft={(a) => edit({ type: 'timer', value: a })}
          cancel={() => {
            edit(undefined)
            back?.()
          }}
          close={() => {
            edit(undefined)
            close?.()
          }}
        />
      )}
      {steps && (
        <div className={css.row}>
          <button onClick={plan ?? (() => open({ mode: 'health', steps }))}>核对分段计划</button>
          <button className="secondary" onClick={() => agent.prepare(undefined)}>
            取消计划草稿
          </button>
        </div>
      )}
      {!draft && <Receipt close={close} />}
      {sharing ? (
        <div className={css.form}>
          <b>本机暂时无法处理，询问模型？</b>
          <small>
            仅将下面这句话发至 {provider}，不附带记忆、历史对话或健康数据。请先检查内容。
          </small>
          <p>{sharing}</p>
          <div className={css.row}>
            {busy ? (
              <button onClick={agent.stop}>停止请求</button>
            ) : (
              <>
                <button onClick={agent.request}>同意并发送</button>
                <button className="secondary" onClick={() => agent.share(undefined)}>
                  返回修改
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <>
          <form
            className={css.compose}
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <textarea
              rows={2}
              maxLength={800}
              aria-label="告诉杉团"
              value={text}
              onChange={(e) => write(e.target.value)}
              placeholder={
                draft ? '继续修改，例如“改成 30 分钟”' : '说说你现在的感受，或告诉我想做什么'
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  submit()
                }
              }}
            />
            <button aria-label="发送给杉团" disabled={!text.trim() || busy} type="submit">
              <Send size={19} />
            </button>
          </form>
          {!draft && !steps && (
            <div className={css.chips}>
              {[
                '我有点累',
                '想活动一下',
                '心情不太好',
                '睡不好',
                '帮我安排今天',
                '查今天的记录',
              ].map((q) => (
                <button key={q} onClick={() => submit(q)}>
                  {q}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {!close && (
        <div className={css.line}>
          <button className={css.link} onClick={() => open({ mode: 'chat' })}>
            更多对话工具
          </button>
          <button className={css.link} onClick={() => open({ mode: 'settings' })}>
            {provider ? '模型设置' : '连接模型（可选）'}
          </button>
        </div>
      )}
    </div>
  )
}
