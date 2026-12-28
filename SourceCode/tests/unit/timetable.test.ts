import { describe, expect, it } from 'vitest'
import { at, start, scenario } from '../fixtures/scenario'
import {
  available,
  arrange,
  lessons,
  tableIssue,
  blankCourse,
  emptyTable,
  records,
  datesOf,
} from '../../src/domain/timetable'
import { snapshotSchema } from '../../src/domain/model'
import { planSchema, type HealthPlan } from '../../src/domain/wellbeing'
import { gridText, parseCourses } from '../../src/domain/courseImport'
import { mirrorPose } from '../../src/domain/mirror'
const date = '2026-12-17'
const math = {
  ...blankCourse(date),
  id: 'c',
  title: '高数',
  start: '15:00',
  end: '16:40',
  repeat: 'odd' as const,
}
const table = { ...emptyTable(date), courses: [math] }
const plan: HealthPlan = {
  date,
  goal: '复习',
  budget: 60,
  done: [],
  steps: [
    { kind: 'study', title: '复习', minutes: 25 },
    { kind: 'walk', title: '步行', minutes: 10 },
    { kind: 'break', title: '放松', minutes: 5 },
  ],
}
describe('课表与全天日程', () => {
  it('学期以周一为起点，跨年保留单双周和例外日期', () => {
    expect(table.term).toBe('2026-12-14')
    expect(datesOf({ ...math, skip: ['2026-12-31'] }, table.term).slice(0, 2)).toEqual([
      date,
      '2027-01-14',
    ])
    const even = { ...math, repeat: 'even' as const, id: 'e' }
    const both = { ...table, courses: [math, even] }
    expect(tableIssue(both)).toBeUndefined()
    expect(lessons(both, '2026-12-24')[0]?.course.id).toBe('e')
    const ctx = scenario()
    ctx.send({ type: 'timetable', table: both })
    ctx.send({
      type: 'timetable',
      table: { ...table, courses: [math, { ...even, repeat: 'weekly' }] },
    })
    expect(snapshotSchema.parse(ctx.state).timetable).toEqual(both)
    expect(
      tableIssue({ ...table, courses: [math, { ...math, start: '16:40', end: '17:00', id: 'd' }] }),
    ).toBeUndefined()
  })
  it('空闲取个人时间与出发前空档的最小值，包含跨夜路程', () => {
    expect(available(table, at('14:00')).minutes).toBe(50)
    expect(available(table, at('14:00'), 3).minutes).toBe(3)
    expect(available(table, at('14:59')).minutes).toBe(0)
    expect(available(table, at('15:00')).inClass).toBe(true)
    expect(available(table, at('16:40')).minutes).toBeUndefined()
    expect(
      available(
        { ...table, courses: [{ ...math, date: '2026-12-18', start: '00:05' }] },
        at('23:50'),
      ).minutes,
    ).toBe(5)
  })
  it('只预览排期，避开课程与通勤，延期保留学习和完成段，拒绝跨天和重叠', () => {
    const times = arrange(plan, table, at('14:20'), 0, 'schedule')
    expect(times).toEqual(['14:20', '16:40', '16:50'])
    expect(plan.times).toBeUndefined()
    const earlier = { ...plan, times: ['14:00', '14:25', '14:35'] }
    expect(arrange(earlier, table, at('14:01'), 20, 'shift')).toEqual(['14:00', '16:40', '16:50'])
    expect(arrange({ ...earlier, done: [0, 1] }, table, at('14:36'), 5, 'shift')).toEqual([
      '14:00',
      '14:25',
      '14:41',
    ])
    expect(arrange({ ...earlier, done: [2] }, table, at('14:01'), 20, 'shift')).toBeUndefined()
    expect(arrange(plan, table, at('23:40'), 0, 'schedule')).toBeUndefined()
    expect(planSchema.safeParse({ ...plan, times: ['14:00', '14:10', '14:38'] }).success).toBe(
      false,
    )
    expect(planSchema.safeParse({ ...plan, times: ['22:30', '23:40', '23:56'] }).success).toBe(
      false,
    )
  })
  it('列表与网格转换为可校对的课程草稿，保留教室和周次', () => {
    const [draft] = parseCourses(
      '星期二 8：00–09：40 高 等 数 学@教A101 2-16周 双周',
      table.term,
      date,
    )
    expect(draft).toMatchObject({
      title: '高等数学',
      room: '教A101',
      date: '2026-12-22',
      repeat: 'even',
      start: '08:00',
      end: '09:40',
      until: '2027-04-04',
    })
    const text = gridText([
      { x: 55, y: 1, text: '周一' },
      { x: 110, y: 1, text: '周三' },
      { x: 3, y: 30, text: '08:00-09:40' },
      { x: 109, y: 31, text: '操作系统' },
    ])
    expect(parseCourses(text, table.term, date)[0]).toMatchObject({
      title: '操作系统',
      date: '2026-12-16',
    })
  })
  it('跨日学习按日截断，保留进行中状态', () => {
    const ctx = scenario()
    ctx.set('2026-12-16T23:40')
    ctx.send(start)
    expect(records(ctx.state, date, at('00:15'))[0]).toMatchObject({
      start: at('00:00'),
      end: at('00:15'),
      running: true,
    })
  })
})
it('补记球类、跑步和自由运动，阻止时间重叠', () => {
  const ctx = scenario()
  for (const [i, kind] of (['ball', 'run', 'other'] as const).entries()) {
    const event = {
      type: 'logSport' as const,
      kind,
      name: kind === 'ball' ? ' 羽毛球 ' : '',
      start: at('1' + i + ':00'),
      end: at('1' + i + ':10'),
    }
    ctx.send(event)
    ctx.send({ ...event, kind: 'other' })
  }
  const rows = snapshotSchema.parse(ctx.state).activities
  expect(rows.map((r) => r.kind)).toEqual(['other', 'run', 'ball'])
  expect(rows[2]).toMatchObject({ name: '羽毛球', actualSec: 600, source: 'manual' })
})
it('肩肘腕镜像跟随，任一关节不可靠就暂停', () => {
  const points = Array.from({ length: 17 }, () => ({ x: 0.5, y: 0.4, visibility: 1 }))
  for (let j = 0; j < 3; j++) {
    points[11 + j * 2]!.x = 0.65 + j * 0.1
    points[12 + j * 2]!.x = 0.35 - j * 0.1
    points[11 + j * 2]!.y -= j * 0.1
  }
  const pose = mirrorPose(points, 4 / 3)!
  expect(pose.left.wrist.y).toBeLessThan(pose.left.elbow.y)
  expect(pose.right.wrist.x).toBeGreaterThan(pose.right.elbow.x)
  points[16]!.visibility = 0.1
  expect(mirrorPose(points, 4 / 3)).toBeUndefined()
  expect(mirrorPose([], 1)).toBeUndefined()
})

it('等距网格中补全漏读的星期，合并同一格的教室行', () => {
  const text = gridText([
    { text: '周一', x: 120, y: 10 },
    { text: '周二', x: 220, y: 10 },
    { text: '08:00-09:40', x: 10, y: 120 },
    { text: '数据结构', x: 318, y: 109 },
    { text: 'A101', x: 310, y: 136 },
  ])
  expect(parseCourses(text, table.term, date)[0]).toMatchObject({
    title: '数据结构',
    date: '2026-12-16',
    room: 'A101',
  })
})
