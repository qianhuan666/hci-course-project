import { expect, test } from '@playwright/test'
import { fakeCamera } from '../fixtures/camera'
import { lessons, routines } from '../../src/domain/studio'

test('首页显露四类并直达四个游戏，不申请摄像头', async ({ page }) => {
  await fakeCamera(page)
  await page.goto('/#/move')
  const tabs = page.getByRole('group', { name: '运动分类' })
  await expect(tabs.getByRole('button')).toHaveText([
    '常规运动4 项',
    '校园轻运动12 个动作',
    '趣味体感4 个游戏',
    '杉团陪练4 种体验',
  ])
  for (const id of ['leaves', 'fruit', 'copy', 'beat'] as const) {
    await tabs.getByRole('button', { name: /趣味体感/ }).click()
    await expect(page.getByRole('button', { name: '开始运动' })).toHaveCount(0)
    await page.getByRole('link', { name: new RegExp(lessons[id][0]) }).click()
    await expect(page.getByRole('button', { name: lessons[id][0], exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.locator('html')).not.toHaveAttribute('data-calls')
    await page.getByRole('link', { name: '返回运动' }).click()
  }
})
test('校园轻运动展示全部项目和提踵限制，无效链接仍可浏览', async ({ page }) => {
  await page.goto('/#/move')
  await page.getByRole('button', { name: /校园轻运动/ }).click()
  const panel = page.getByRole('region', { name: '校园轻运动' })
  for (const id of routines.filter((id) => lessons[id][1] !== '趣味挑战')) {
    await expect(panel.getByRole('link', { name: new RegExp(lessons[id][0]) })).toHaveAttribute(
      'href',
      '#/move/studio?routine=' + id,
    )
  }
  await panel.getByRole('link', { name: /站姿提踵/ }).click()
  await expect(page.getByRole('button', { name: '开启相机' })).toHaveCount(0)
  await page.goto('/#/move/studio?routine=invalid')
  await page.reload()
  await expect(page.getByRole('button', { name: '坐姿抬臂', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})
