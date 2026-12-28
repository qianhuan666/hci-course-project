import { blankCourse, monday, plusDays, type Course } from './timetable'
export type Cell = { text: string; x: number; y: number }
const dow = /(?:周|星期|礼拜)([一二三四五六日天1-7])/
const compact = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/星期夭/g, '星期天')
    .replace(/周[—-]/g, '周一')
    .replace(/[—–~至]/g, '-')
const times = /(\d{1,2})[:.](\d{2})-?(\d{1,2})[:.](\d{2})/
const dayIndex = (d: string) =>
  Number(d) > 0 ? Number(d) - 1 : '一二三四五六日'.indexOf(d.replace('天', '日'))
export function parseCourses(text: string, firstWeek: string, selected: string): Course[] {
  const courses: Course[] = []
  let current = ''
  for (const line of text.split(/\n|；/)) {
    // Keep the boundary between a room number and a week range (A101 2-16周).
    const normalized = line.normalize('NFKC').replace(/[—–~至]/g, '-')
    const span = normalized.match(/(\d{1,2})\s*-\s*(\d{1,2})\s*周/)
    const raw = compact(span ? normalized.replace(span[0], '') : normalized)
    const match = raw.match(dow)
    if (match) current = match[1]!
    const period = raw.match(times)
    if (!period) continue
    const title = raw
      .replace(times, '')
      .replace(dow, '')
      .replace(/[单双]周|[()[\]|]/g, '')
      .replace(/^[,:-]+|[,:-]+$/g, '')
    const pieces = title.split(/@|教室[:]?|地点[:]?|,/)
    const date = current
      ? plusDays(
          monday(firstWeek),
          dayIndex(current) + (span ? Math.max(0, Number(span[1]) - 1) * 7 : 0),
        )
      : selected
    const c = blankCourse(date)
    c.title = (pieces[0] ?? '').slice(0, 60)
    c.room = (pieces[1] ?? '').slice(0, 60)
    c.start = period[1]!.padStart(2, '0') + ':' + period[2]
    c.end = period[3]!.padStart(2, '0') + ':' + period[4]
    c.repeat = !current
      ? 'once'
      : raw.includes('单周')
        ? 'odd'
        : raw.includes('双周')
          ? 'even'
          : 'weekly'
    if (span) c.until = plusDays(firstWeek, (Math.max(1, Number(span[2])) - 1) * 7 + 6)
    courses.push(c)
  }
  return courses.slice(0, 80)
}
// A grid may have weekdays in the top row and one time range per row at the left.
export function gridText(cells: Cell[]) {
  const headers = cells
    .filter((v) => dow.test(compact(v.text)) && compact(v.text).length <= 4)
    .sort((a, b) => a.x - b.x)
  const rows = cells.filter((v) => times.test(compact(v.text))).sort((a, b) => a.y - b.y)
  if (headers.length < 2 || !rows.length) return ''
  const weekdayIndex = (h: Cell) => dayIndex(compact(h.text).match(dow)![1]!)
  const first = headers[0]!,
    last = headers[headers.length - 1]!
  const pitch = (last.x - first.x) / (weekdayIndex(last) - weekdayIndex(first))
  // If a weekday heading was missed, interpolate only on a consistent grid.
  const regular =
    Number.isFinite(pitch) &&
    pitch > 0 &&
    headers.every(
      (h) => Math.abs((h.x - first.x) / pitch - (weekdayIndex(h) - weekdayIndex(first))) < 0.2,
    )
  const groups = new Map<string, string[]>()
  for (const cell of [...cells].sort((a, b) => a.y - b.y)) {
    if (
      headers.includes(cell) ||
      rows.includes(cell) ||
      cell.y <= headers[0]!.y ||
      cell.x <= rows[0]!.x ||
      !/[\u4e00-\u9fffA-Za-z]/.test(cell.text)
    )
      continue
    const col = headers.reduce((best, h) =>
      Math.abs(h.x - cell.x) < Math.abs(best.x - cell.x) ? h : best,
    )
    const row = rows.reduce((best, r) =>
      Math.abs(r.y - cell.y) < Math.abs(best.y - cell.y) ? r : best,
    )
    const offset = (cell.x - first.x) / pitch
    const index =
      regular && Math.abs(offset - Math.round(offset)) < 0.34
        ? weekdayIndex(first) + Math.round(offset)
        : weekdayIndex(col)
    if (index < 0 || index > 6) continue
    const key = '周' + '一二三四五六日'[index] + ' ' + compact(row.text).match(times)![0]
    const lines = groups.get(key) ?? []
    lines.push(cell.text)
    groups.set(key, lines)
  }
  return [...groups]
    .map(
      ([key, lines]) =>
        key +
        ' ' +
        lines
          .map((text, i) =>
            i > 0 && /^(?:[A-Za-z]+\d|.*(?:教室|楼|馆))/.test(compact(text)) ? '@' + text : text,
          )
          .join(' '),
    )
    .join('\n')
}
