import { Link } from 'react-router-dom'
import { useApp, useNow } from '../../app/state'
import { carePreferences } from '../../domain/carePreferences'
import { useAgent } from './AgentState'
import css from './Agent.module.css'

export function CareInsights({ controls = false }: { controls?: boolean }) {
  const { state } = useApp()
  const { profile, patch } = useAgent()
  const insights = carePreferences(state, useNow())
  if (!controls && !insights.enabled) return null
  return (
    <section className={css.form} aria-label="关怀偏好与反馈">
      {controls ? (
        <>
          <label className={css.check}>
            <input
              type="checkbox"
              checked={!!profile.adaptCare}
              disabled={!profile.memoryOn}
              onChange={(e) =>
                patch(
                  e.target.checked
                    ? { adaptCare: true }
                    : { adaptCare: false, careResponses: undefined },
                )
              }
            />
            允许杉团按反馈调整关怀
          </label>
          <small>
            仅在本机参考已确认的活动偏好和最近 7 天的活动后感受，记录最多 12
            次关怀选择。关闭后清除选择，不删除健康记录。不会开启系统通知。
          </small>
          {!profile.memoryOn && <small>记忆已暂停，暂不个性化。</small>}
        </>
      ) : (
        <div className={css.line}>
          <b>最近 7 天的感受</b>
          <Link to="/agent/memory">管理偏好</Link>
        </div>
      )}
      {insights.enabled && (
        <>
          {insights.rows.map((r) => (
            <div key={r.kind}>
              <b>
                {r.title} · {r.total} 次反馈
              </b>
              <p>
                感觉好转 {r.better} 次 · 更累了 {r.worse} 次 · 其他 {r.total - r.better - r.worse}{' '}
                次
              </p>
            </div>
          ))}
          <small>
            {insights.reason || '没有明确的偏好时，至少两次一致的反馈才会改变建议顺序。'}
          </small>
          <small>
            {profile.care ? '空档关怀最小间隔 ' + insights.interval + ' 分钟' : '空档关怀已关闭'}
            {insights.slowed && profile.care
              ? ' · 连续两次推迟或关闭，暂时延长间隔。接受建议后恢复。'
              : ''}
          </small>
          {controls && !!profile.careResponses?.length && (
            <button className="secondary" onClick={() => patch({ careResponses: undefined })}>
              清除关怀选择
            </button>
          )}
        </>
      )}
    </section>
  )
}
