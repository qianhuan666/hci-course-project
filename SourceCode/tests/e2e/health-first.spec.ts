import { test, expect } from '@playwright/test'
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-17T09:00:00+08:00'))
  await page.route('**/api.open-meteo.com/**', (r) => r.abort())
})
test('晨间关怀跨入口只显示一次，首屏可补录精力', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByLabel('空档关怀建议').check()
  const nav = page.getByRole('navigation')
  await nav.getByRole('link', { name: '今天' }).click()
  const care = page.getByRole('region', { name: '杉团关怀' })
  await expect(care).toContainText('昨晚休息得怎么样')
  await nav.getByRole('link', { name: 'AI 杉团' }).click()
  await expect(page.getByLabel('告诉杉团')).toBeVisible()
  await expect(care).toHaveCount(0)
  await nav.getByRole('link', { name: '今天' }).click()
  await care.getByRole('link', { name: '晨间自评' }).click()
  await page.getByRole('group', { name: '晨间精力' }).getByText('犯困').click()
  await expect(page.getByRole('region', { name: '当前状态' })).toContainText('2 / 5')
})
test('疲惫时只预览恢复日，未经确认不落盘', async ({ page }) => {
  await page.goto('/#/agent')
  await page.getByLabel('告诉杉团').fill('我今天有点累')
  await page.getByRole('button', { name: '发送给杉团' }).click()
  await page.getByRole('link', { name: '预览减量' }).click()
  await expect(page.getByRole('button', { name: '采纳计划' })).toBeVisible()
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('campus-health.snapshot') ?? '{}').healthPlan,
    ),
  ).toBeUndefined()
})
