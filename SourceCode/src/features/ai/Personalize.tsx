import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useApp } from '../../app/state'
import { weatherDescription } from '../../domain/weather'
import { placeNames } from '../../ui/common'
import css from './Assistant.module.css'

export default function Personalize({
  plan,
  taskDraft,
  write,
}: {
  plan: boolean
  taskDraft?: string
  write: Dispatch<SetStateAction<string>>
}) {
  const { place, minutes, services } = useApp()
  const [task, setTask] = useState(taskDraft ?? '')
  const [time, setTime] = useState('')
  const [loading, wait] = useState(false)
  const [failed, fail] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const valid =
    !!task.trim() && Number.isInteger(Number(time)) && Number(time) > 0 && Number(time) <= 720
  function append(text: string) {
    write((s) => (s.includes(text) ? s : (s.trim() + ' ' + text).trim().slice(0, 800)))
  }
  async function weather() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 8000)
    wait(true)
    fail(false)
    try {
      const data = await services.weather(controller.signal)
      if (!controller.signal.aborted)
        append(
          '校园天气' + weatherDescription(data.code) + '，' + Math.round(data.temperature) + '℃。',
        )
    } catch {
      fail(true)
    } finally {
      window.clearTimeout(timeout)
      wait(false)
      request.current = null
    }
  }
  return (
    <section className={css.report}>
      {plan && (
        <>
          <div className={css.plan}>
            <label>
              学习内容
              <input
                value={task}
                onChange={(e) => setTask(e.target.value)}
                placeholder="例如，复习高数"
                maxLength={80}
              />
            </label>
            <label>
              可用分钟
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={720}
                value={time}
                onChange={(e) => setTime(e.target.value)}
                placeholder="40"
              />
            </label>
          </div>
          <button
            className={css.link}
            disabled={!valid}
            onClick={() =>
              write(
                '我有 ' +
                  time +
                  ' 分钟，想完成“' +
                  task.trim() +
                  '”。请帮我安排学习和休息，标明各段时长，总时长不超过 ' +
                  time +
                  ' 分钟。',
              )
            }
          >
            填入规划问题
          </button>
        </>
      )}
      <div>
        <small>按需补充到问题，确认后再发送</small>
      </div>
      <div className={css.inline}>
        {place && (
          <button className={css.link} onClick={() => append('当前在' + placeNames[place] + '。')}>
            ＋{placeNames[place]}
          </button>
        )}
        {minutes !== undefined && (
          <button
            className={css.link}
            onClick={() => (plan ? setTime(String(minutes)) : append('有 ' + minutes + ' 分钟。'))}
          >
            ＋{minutes} 分钟
          </button>
        )}
        <button className={css.link} onClick={() => void weather()} disabled={loading}>
          {loading ? '读取中…' : '＋校园天气'}
        </button>
      </div>
      {failed && <small role="status">天气暂时不可用，可以直接提问。</small>}
    </section>
  )
}
