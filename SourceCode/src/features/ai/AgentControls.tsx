import { CareInsights } from './CareInsights'
import { activeMemories } from '../../domain/agent'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp, useNow } from '../../app/state'
import { dayKey, timeOf } from '../../domain/time'
import {
  memoryInput,
  memoryLabels,
  type Memory,
  type MemoryInput,
  type Profile,
} from '../../domain/agent'
import { ConfirmButton } from '../../ui/common'
import { useAgent } from './AgentState'
import css from './Agent.module.css'

export function AgentSettings() {
  const { profile, patch } = useAgent()
  const now = useNow()
  return (
    <section className={'panel ' + css.preferences}>
      <h2>交互与权限</h2>
      <label>
        杉团操作权限
        <select
          value={profile.permission}
          onChange={(e) =>
            patch({ permission: e.target.value === 'suggest' ? 'suggest' : 'confirm' })
          }
        >
          <option value="suggest">L0 · 仅提供建议</option>
          <option value="confirm">L1 · 确认后执行</option>
        </select>
      </label>
      <small>仅建议时，杉团可提供草稿，计时与补记请在功能页手动完成。模型分享另行授权。</small>
      <label className={css.check}>
        <input
          type="checkbox"
          checked={!!profile.care}
          onChange={(e) => patch({ care: e.target.checked })}
        />
        空档关怀建议
      </label>
      {profile.care && (
        <>
          <label className={css.check}>
            <input
              type="checkbox"
              checked={!!profile.emotionalCare}
              onChange={(e) => patch({ emotionalCare: e.target.checked })}
            />
            优先提供情绪关怀
          </label>
          <small>
            仅在本机结合今日自评、已同意展示的学习压力和考试周设置，优先提供倾听。日记和压力来源不发送给模型，也不显示在锁屏。
          </small>
        </>
      )}
      <label>
        关怀最小间隔
        <select
          value={profile.frequency ?? '60'}
          onChange={(e) => patch({ frequency: e.target.value as Profile['frequency'] })}
        >
          {['30', '60', '120'].map((n) => (
            <option key={n} value={n}>
              {n} 分钟
            </option>
          ))}
        </select>
      </label>
      <small>
        在杉团页和首页按需显示，可单独开启杉团关怀通知。健康计划按设定时间提醒，免打扰时静默。
      </small>
      {(profile.dismissed === dayKey(now) || (profile.deferUntil ?? 0) > now) && (
        <button
          className="secondary"
          onClick={() =>
            patch({ dismissed: undefined, deferUntil: undefined, lastPrompt: undefined })
          }
        >
          恢复关怀提醒
        </button>
      )}
      <CareInsights controls />
      <Link to="/agent/memory">管理杉团记忆</Link>
    </section>
  )
}
function Fields({ item, change }: { item: MemoryInput; change: (v: MemoryInput) => void }) {
  return (
    <>
      <label>
        记忆内容
        <input
          value={item.text}
          maxLength={100}
          onChange={(e) => change({ ...item, text: e.target.value })}
        />
      </label>
      <div className={css.pair}>
        <label>
          用途
          <select
            value={item.kind}
            onChange={(e) => change({ ...item, kind: e.target.value as MemoryInput['kind'] })}
          >
            {Object.entries(memoryLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          有效至（可选）
          <input
            type="date"
            value={item.until ?? ''}
            onChange={(e) => change({ ...item, until: e.target.value || undefined })}
          />
        </label>
      </div>
      {item.kind === 'goal' && !item.until && (
        <small>阶段目标建议填写结束日期，留空将长期保留。</small>
      )}
    </>
  )
}
export function MemoryForm({
  topic,
  saved,
  candidate,
  change,
  finish,
}: {
  topic?: Memory['topic']
  saved?: Memory
  candidate?: MemoryInput
  change?: (v: MemoryInput) => void
  finish: () => void
}) {
  const { services } = useApp()
  const { profile, patch } = useAgent()
  const [personal, edit] = useState<MemoryInput>(
    saved
      ? { text: saved.text, kind: saved.kind, until: saved.until }
      : {
          text: '',
          kind:
            topic === '学习时段'
              ? 'study'
              : topic === '运动偏好'
                ? 'movement'
                : topic === '当前目标'
                  ? 'goal'
                  : 'routine',
        },
  )
  const item = candidate ?? personal
  const today = dayKey(useNow())
  const duplicate = profile.memories.some((m) => m.id !== saved?.id && m.text === item.text.trim())
  const valid = memoryInput.safeParse(item)
  const issue = duplicate
    ? '这条记忆已经存在。'
    : item.until && item.until < today
      ? '结束日期已过。'
      : !saved && profile.memories.length >= 100
        ? '最多保留 100 条，请先整理。'
        : undefined
  function save() {
    if (!profile.memoryOn || issue || !valid.success) return
    const row: Memory = {
      ...valid.data,
      topic: saved?.topic ?? topic,
      id: saved?.id ?? services.newId(),
      confirmedAt: services.clock.now(),
      source: saved?.source ?? (candidate ? 'chat' : 'manual'),
      enabled: saved?.enabled ?? true,
    }
    patch({
      memories: saved
        ? profile.memories.map((m) => (m.id === saved.id ? row : m))
        : [row, ...profile.memories],
    })
    finish()
  }
  return (
    <div className={css.form}>
      <Fields item={item} change={change ?? edit} />
      {issue && <small role="alert">{issue}</small>}
      <div className={css.row}>
        <button disabled={!valid.success || !!issue || !profile.memoryOn} onClick={save}>
          {candidate ? '确认记住' : '保存记忆'}
        </button>
        <button className="secondary" onClick={finish}>
          {candidate ? '忽略' : '取消'}
        </button>
      </div>
    </div>
  )
}
export function Candidates() {
  const { draft, edit } = useAgent()
  if (draft?.type !== 'memory') return null
  const list = draft.value
  return (
    <section className={css.stack} aria-label="候选记忆">
      <h3>只记住你选的内容</h3>
      {list.map((item, i) => (
        <MemoryForm
          key={i}
          candidate={item}
          change={(next) =>
            edit({ type: 'memory', value: list.map((v, j) => (j === i ? next : v)) })
          }
          finish={() => {
            const rest = list.filter((_, j) => i !== j)
            edit(rest.length ? { type: 'memory', value: rest } : undefined)
          }}
        />
      ))}
      <button className="secondary" onClick={() => edit(undefined)}>
        取消全部候选
      </button>
    </section>
  )
}
export function MemoryLibrary() {
  const { profile, patch } = useAgent()
  const { memories, memoryOn } = profile

  const [editing, edit] = useState<string>()
  const today = dayKey(useNow())
  const active = activeMemories(profile, today)
  return (
    <section className={css.stack} aria-label="杉团记忆库">
      <div className={css.line}>
        <h2>记忆库 · {memories.length}</h2>
        <label className={css.check}>
          <input
            type="checkbox"
            checked={memoryOn}
            onChange={(e) => patch({ memoryOn: e.target.checked })}
          />
          启用记忆
        </label>
      </div>
      <CareInsights controls />
      <p>
        {memoryOn
          ? '当前可用 ' + active.length + ' 条。偏好仅供本机提示，未确认的内容不会写入记忆库。'
          : '已暂停提取与使用，已保存的内容仍可查看或删除。'}{' '}
        不会自动发送给模型。
      </p>
      {memoryOn &&
        (editing === 'new' ? (
          <MemoryForm finish={() => edit(undefined)} />
        ) : (
          <button className="secondary" onClick={() => edit('new')}>
            添加记忆
          </button>
        ))}
      {memories.map((m) => (
        <article className={css.form} key={m.id}>
          <small>
            {memoryLabels[m.kind]}
            {m.topic ? ' · ' + m.topic : ''} · {m.source === 'chat' ? '对话确认' : '手动添加'} ·{' '}
            {dayKey(m.confirmedAt)} {timeOf(m.confirmedAt)}
          </small>
          {editing === m.id && memoryOn ? (
            <MemoryForm saved={m} finish={() => edit(undefined)} />
          ) : (
            <>
              <b>{m.text}</b>
              <small>
                {m.until && m.until < today
                  ? '已过期'
                  : !memoryOn || !m.enabled
                    ? '已暂停'
                    : m.until
                      ? '有效至 ' + m.until
                      : '长期有效'}
              </small>
              <div className={css.row}>
                <button className="secondary" disabled={!memoryOn} onClick={() => edit(m.id)}>
                  编辑
                </button>
                <button
                  className="secondary"
                  disabled={!memoryOn}
                  onClick={() =>
                    patch({
                      memories: memories.map((v) =>
                        v.id === m.id ? { ...v, enabled: !v.enabled } : v,
                      ),
                    })
                  }
                >
                  {m.enabled ? '暂停' : '启用'}
                </button>
                <ConfirmButton
                  label="删除记忆"
                  message="从本机永久删除这条偏好？"
                  confirm={() => patch({ memories: memories.filter((v) => v.id !== m.id) })}
                />
              </div>
            </>
          )}
        </article>
      ))}
      {(!!memories.length ||
        !!profile.pace ||
        !!profile.adaptCare ||
        !!profile.careResponses?.length) && (
        <ConfirmButton
          label="清空记忆库"
          message="清空记忆、规划偏好和关怀选择并停用个性化？健康记录会保留。"
          confirm={() =>
            patch({
              memories: [],
              pace: undefined,
              previousPace: undefined,
              careResponses: undefined,
              adaptCare: false,
            })
          }
        />
      )}
    </section>
  )
}
