import { expect, it } from 'vitest'
import { campusSky, beatPeriods, defaultSite, campusSites } from '../../src/domain/campusView'
import { routines, StudioTracker, copySet } from '../../src/domain/studio'
it('每个练习都有对应视角，五档灯光按本地时段变化', () => {
  for (const id of routines)
    expect(campusSites.some(([site]) => site === defaultSite[id])).toBe(true)
  expect(
    [0, 6, 9, 17, 19, 23].map((h) =>
      campusSky(Date.parse('2027-01-01T00:00:00+08:00') + h * 3600000),
    ),
  ).toEqual(['深夜', '清晨', '日间', '黄昏', '夜晚', '深夜'])
  expect(beatPeriods.map((t) => 120000 / t)).toEqual([60, 80, 100])
})
it('组合提示和识别器按同一顺序，重看不会跳题', () => {
  expect(copySet(0, '轻松')).toEqual(['up'])
  expect(copySet(1, '标准')).toEqual(['up', 'left'])
  expect(copySet(3, '挑战')).toEqual(['right', 'up', 'left'])
  for (let i = 0; i < 12; i++)
    expect(new StudioTracker('copy', i, '挑战').update([], 0).target).toBe(
      copySet(i, '挑战')[i % 3],
    )
})
it('采叶轻松难度降低目标，接果实轻松难度缩短侧移距离', () => {
  function target(game: 'fruit' | 'leaves', easy: boolean) {
    const t = new StudioTracker(game, 0, easy ? '轻松' : '标准')
    const body = Array.from({ length: 33 }, (_, i) => ({
      x: i % 2 ? 0.62 : 0.38,
      y: i === 11 || i === 12 ? 0.42 : 0.7,
      visibility: 1,
    }))
    for (let i = 0; i < 40; i++) t.update(body, i * 120)
    return t.update(body, 4800).goal!
  }
  expect(target('leaves', true).y).toBeGreaterThan(target('leaves', false).y)
  expect(Math.abs(target('fruit', true).x - 0.5)).toBeLessThan(
    Math.abs(target('fruit', false).x - 0.5),
  )
})
