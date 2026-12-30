import { useState, useEffect, useRef } from 'react'
import { reviewText } from '../../domain/coach'
import { useAssistant } from './Assistant'
import css from './CoachReview.module.css'
export function CoachReview({
  action,
  seconds,
  recognized,
  total,
  rhythm,
  feeling,
  children,
}: {
  action: string
  seconds: number
  recognized: number
  total: number | null
  rhythm?: string
  feeling?: string
  children?: React.ReactNode
}) {
  const { coach } = useAssistant()
  const valid =
    total !== null &&
    Number.isSafeInteger(total) &&
    total >= 0 &&
    total <= 999999 &&
    Number.isSafeInteger(seconds) &&
    seconds >= 0 &&
    seconds <= 86400
  const text = valid ? reviewText(action, seconds, recognized, total, rhythm, feeling) : ''
  const pending = useRef<AbortController | null>(null)
  const [busy, wait] = useState(false)
  const [message, show] = useState('')
  const host = coach?.host
  useEffect(() => {
    show('')
    wait(false)
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [text, host])
  async function send() {
    if (!coach || pending.current || !text) return
    if (!navigator.onLine) {
      show('当前离线，本机复盘仍可用。')
      return
    }
    const controller = new AbortController()
    pending.current = controller
    show('')
    wait(true)
    try {
      const result = await coach.review(text, controller)
      if (pending.current === controller) show(result)
    } catch {
      if (pending.current === controller) show('生成未完成，仍可核对并保存本机记录。')
    } finally {
      if (pending.current === controller) {
        pending.current = null
        wait(false)
      }
    }
  }
  return (
    <section className={css.review} aria-label="杉团陪练报告">
      <h3>杉团陪练报告</h3>
      {rhythm && <p>{rhythm}</p>}
      {children}
      {valid && total !== recognized && (
        <p>
          {total > recognized
            ? '有 ' + (total - recognized) + ' 次镜头未能确认。'
            : '已按你的核对结果调整。'}{' '}
          保存时以本人核对为准。
        </p>
      )}
      <small>镜头只记录完整动作，不评价姿势好坏。</small>
      {coach ? (
        <details>
          <summary>让杉团帮我复盘</summary>
          <p>{text || '请先核对时长和次数。'}</p>
          <small>仅本次发送以上摘要到 {host}。不含画面、关键点、日记和聊天历史。</small>
          {busy ? (
            <button
              type="button"
              onClick={() => {
                pending.current?.abort()
                pending.current = null
                wait(false)
              }}
            >
              取消生成
            </button>
          ) : (
            <button type="button" disabled={!valid} onClick={send}>
              同意并发送本次摘要
            </button>
          )}
          {message && <p role="status">{message}</p>}
        </details>
      ) : (
        <small>当前为本机复盘，可在杉团中连接模型。</small>
      )}
    </section>
  )
}
