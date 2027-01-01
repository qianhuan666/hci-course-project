import { test, expect } from '@playwright/test'
import { routines } from '../../src/domain/studio'
import { defaultSite } from '../../src/domain/campusView'
test('16 个练习依动作切换校园，静景不加载三维资源', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const id of routines) {
    await page.goto('/#/move/studio?routine=' + id)
    const world = page.locator('[data-campus]')
    await expect(world).toHaveAttribute('data-campus', String(defaultSite[id]))
    await expect(world.locator('iframe')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
test('校园偏好随页面恢复，专注和训练独立保存', async ({ page }) => {
  const b = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/#/move/studio?routine=lift')
  await b('校园场景设置').click()
  await b('银杏广场').click()
  await b('轻量静景').click()
  await b('完成').click()
  await page.reload()
  await expect(page.locator('[data-campus]')).toHaveAttribute('data-campus', '10')
  await expect(page.locator('[data-campus]')).toHaveAttribute('data-camera-mode', 'light')
  await page.goto('/#/study')
  await b('开始学习').click()
  await expect(page.locator('[data-campus]')).toHaveAttribute('data-campus', '11')
  await expect(page.locator('[data-campus] iframe')).toHaveCount(1)
  await b('校园场景设置').click()
  await b('轻量静景').click()
  await b('完成').click()
  await expect(page.locator('[data-campus] iframe')).toHaveCount(0)
  await expect(page.getByRole('timer')).toBeVisible()
})
