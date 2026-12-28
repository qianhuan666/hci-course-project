import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../app/state'
import { parseCourses } from '../../domain/courseImport'
import {
  blankCourse,
  datesOf,
  plusDays,
  tableIssue,
  type Course,
  type Timetable,
} from '../../domain/timetable'
import css from './Schedule.module.css'
export const repeats = { once: '仅这一次', weekly: '每周', odd: '单周', even: '双周' }
export type Edit = { kind: 'new' | 'edit' | 'move' | 'import'; original?: Course }
export function CourseEditor({
  table,
  date,
  edit,
  finish,
}: {
  table: Timetable
  date: string
  edit: Edit
  finish: (date?: string) => void
}) {
  const { services, send } = useApp()
  const original = edit.original
  const [drafts, change] = useState<Course[]>(() =>
    edit.kind === 'import'
      ? []
      : [
          original && edit.kind !== 'move'
            ? original
            : {
                ...blankCourse(date),
                ...(original
                  ? {
                      title: original.title,
                      room: original.room,
                      start: original.start,
                      end: original.end,
                    }
                  : {}),
                id: services.newId(),
              },
        ],
  )
  const [raw, setRaw] = useState('')
  const [image, setImage] = useState<string>()
  const [error, setError] = useState('')
  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image)
    },
    [image],
  )
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'start' })
    return () => controller.current?.abort()
  }, [])
  function read(text: string) {
    setError('')
    const rows = parseCourses(text, table.term, date)
    change(rows.map((row) => ({ ...row, id: services.newId() })))
    setStatus(
      rows.length
        ? '生成了 ' + rows.length + ' 条草稿，请逐条核对。'
        : '没有读到完整时段，请修改文本或手动添加。',
    )
  }
  async function importFile(file: File) {
    controller.current?.abort()
    const req = new AbortController()
    controller.current = req
    setBusy(true)
    setImage(
      file.size <= 12 * 1024 * 1024 && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
        ? URL.createObjectURL(file)
        : undefined,
    )
    change([])
    setRaw('')
    setError('')
    setStatus('正在加载本机识别模型…')
    const timeout = window.setTimeout(() => {
      if (controller.current === req) {
        req.abort()
        setBusy(false)
        setStatus('识别超时，可以裁剪截图再试，或手动输入。')
      }
    }, 90000)
    try {
      const { readSchedule } = await import('../../adapters/courseOcr')
      if (req.signal.aborted) return
      const text = await readSchedule(file, req.signal, setStatus)
      if (!req.signal.aborted) {
        setRaw(text)
        read(text)
      }
    } catch (e) {
      if (!req.signal.aborted)
        setStatus(
          e instanceof Error && e.message.startsWith('请选择')
            ? e.message
            : '无法识别这张图，请重试或手动输入。',
        )
    } finally {
      window.clearTimeout(timeout)
      if (!req.signal.aborted) setBusy(false)
    }
  }
  function apply() {
    const rest = table.courses.flatMap((c) =>
      c.id !== original?.id
        ? [c]
        : edit.kind === 'move' && c.repeat !== 'once'
          ? [{ ...c, skip: [...c.skip, date] }]
          : [],
    )
    const next = { ...table, courses: [...rest, ...drafts] }
    const issue = tableIssue(next)
    if (issue) {
      setError(issue)
      return
    }
    send({ type: 'timetable', table: next })
    const days = datesOf(drafts[0]!, table.term)
    finish(days.includes(date) ? date : (days[0] ?? drafts[0]?.date))
  }
  return (
    <section ref={panel} className={css.card} aria-label="课程编辑">
      <h2>
        {
          { new: '添加课程', edit: '编辑课程', move: '仅调整这一次', import: '导入课表截图' }[
            edit.kind
          ]
        }
      </h2>
      {edit.kind !== 'move' && (
        <small>第 1 周从 {table.term} 开始，可在「学期和路程设置」中更改。</small>
      )}
      {edit.kind === 'import' && (
        <>
          <p>
            图片只在本机识别。请截取含星期和起止时间的区域。节次表需补入时间，缺失的星期可能按列间距推算，请对照原图核对。
          </p>
          <label>
            选择课表截图
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void importFile(file)
                e.target.value = ''
              }}
            />
          </label>
          {image && (
            <details className={css.preview} open>
              <summary>对照原图</summary>
              <img src={image} alt="待核对的课表截图" />
            </details>
          )}
          <label>
            识别文本 · 可粘贴或修正
            <textarea
              rows={4}
              disabled={busy}
              value={raw}
              placeholder={
                '周一 08:00-09:40 高等数学@教A101 1-16周 单周\n周三 14:00-15:40 数据结构'
              }
              onChange={(e) => setRaw(e.target.value)}
            />
          </label>
          <small>每行一门。缺少星期时按当前日期生成单次课程。重新解析会覆盖下方草稿。</small>
          <button className="secondary" disabled={!raw.trim() || busy} onClick={() => read(raw)}>
            从文本重新生成
          </button>
        </>
      )}
      {status && (
        <p className={css.info} role="status">
          {status}
        </p>
      )}
      {drafts.map((c, i) => {
        function patch(part: Partial<Course>) {
          setError('')
          change(drafts.map((row) => (row.id === c.id ? { ...row, ...part } : row)))
        }
        return (
          <div className={css.fields} key={c.id}>
            {edit.kind === 'import' && (
              <div className={css.row}>
                <b>第 {i + 1} 门</b>
                <button className="secondary" onClick={() => change(drafts.filter((d) => d !== c))}>
                  移除
                </button>
              </div>
            )}
            <label>
              课程名称
              <input
                maxLength={60}
                placeholder="例如，数据结构"
                value={c.title}
                onChange={(e) => patch({ title: e.target.value })}
              />
            </label>
            <label>
              教室（选填）
              <input
                maxLength={60}
                value={c.room}
                onChange={(e) => patch({ room: e.target.value })}
              />
            </label>
            <label>
              上课日期
              <input
                type="date"
                min="2000-01-01"
                max="2099-12-31"
                value={c.date}
                onChange={(e) => patch({ date: e.target.value })}
              />
            </label>
            <div className={css.pair}>
              <label>
                上课时间
                <input
                  type="time"
                  value={c.start}
                  onChange={(e) => patch({ start: e.target.value })}
                />
              </label>
              <label>
                下课时间
                <input type="time" value={c.end} onChange={(e) => patch({ end: e.target.value })} />
              </label>
            </div>
            {edit.kind !== 'move' && (
              <label>
                重复方式
                <select
                  value={c.repeat}
                  onChange={(e) =>
                    patch({
                      repeat: e.target.value as Course['repeat'],
                      until: c.date && c.until < c.date ? plusDays(c.date, 17 * 7) : c.until,
                    })
                  }
                >
                  {Object.entries(repeats).map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {c.repeat !== 'once' && (
              <label>
                重复到
                <input
                  type="date"
                  min={c.date}
                  value={c.until}
                  onChange={(e) => patch({ until: e.target.value })}
                />
              </label>
            )}
          </div>
        )
      })}
      {edit.kind === 'import' && (
        <button
          className="secondary"
          disabled={busy}
          onClick={() => change([...drafts, { ...blankCourse(date), id: services.newId() }])}
        >
          补充一门
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <div className={css.row}>
        <button disabled={busy || !drafts.length} onClick={apply}>
          {edit.kind === 'import' ? '确认导入' : '保存课程'}
        </button>
        <button className="secondary" onClick={() => finish()}>
          取消
        </button>
      </div>
    </section>
  )
}
