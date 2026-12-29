import { test, expect, type Page } from '@playwright/test'
const nav = (p: Page) => p.getByRole('navigation', { name: '主导航' })
const hub = (p: Page) => nav(p).getByRole('link', { name: /^健康(中心)?$/ })
const active = (p: Page) => nav(p).locator('[aria-current="page"]')
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-17T22:00:00+08:00'))
  await page.route('**/api.open-meteo.com/**', (r) => r.abort())
  await page.goto('/#/today')
})
test('六栏和分组侧栏可互切，日程与健康子页保持正确高亮', async ({ page, isMobile }) => {
  await expect(nav(page).getByRole('link')).toHaveText(
    isMobile
      ? ['AI 杉团', '今天', '学习', '运动', '休息', '健康']
      : [
          'AI 杉团',
          '今天',
          '日程课表',
          '学习',
          '运动',
          '休息',
          '健康中心',
          '数据趋势',
          '情绪日记',
          '设置',
        ],
  )
  await expect(page.getByRole('link', { name: /每周健康回顾/ })).toHaveCount(0)
  await hub(page).click()
  await expect(page.getByRole('heading', { name: '健康中心' })).toBeVisible()
  await expect(active(page)).toHaveText(isMobile ? '健康' : '健康中心')
  await page.getByRole('link', { name: /情绪日历/ }).click()
  await expect(active(page)).toHaveText(isMobile ? '健康' : '情绪日记')
  await page.getByText('返回健康中心').click()
  await page.getByRole('link', { name: /全天日程/ }).click()
  await expect(active(page)).toHaveText(isMobile ? '今天' : '日程课表')
  await page.getByText('返回健康中心').click()
  await page.getByText('每周健康回顾', { exact: true }).click()
  await expect(page.getByText('返回健康中心')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(nav(page).getByRole('link')).toHaveCount(6)
  await expect(active(page)).toHaveText('健康')
  await hub(page).click()
  await expect(page.getByRole('region', { name: '健康档案' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await page.setViewportSize({ width: 1024, height: 500 })
  await expect(active(page)).toHaveText('健康中心')
  await nav(page).getByRole('link', { name: 'AI 杉团' }).click()
  await expect(active(page)).toHaveText('AI 杉团')
  await expect(page.getByLabel('告诉杉团')).toBeVisible()
  await nav(page).getByText('设置').click()
  await expect(page).toHaveURL(/#\/settings$/)
})
test('空档案可补记，日期可查看实际记录，目标与 AI 入口可用', async ({ page }) => {
  await hub(page).click()
  const archive = page.getByRole('region', { name: '健康档案' })
  await archive.getByText('补记运动').click()
  await page.getByText('保存步行', { exact: true }).click()
  await expect(page).toHaveURL(/#\/today\/trends/)
  await hub(page).click()
  await archive.getByRole('link', { name: /2026-12-17 .*运动5分钟/ }).click()
  await expect(page).toHaveURL(/day=2026-12-17/)
  await page.getByText('返回健康中心').click()
  await page.getByRole('button', { name: /AI 健康计划/ }).click()
  await expect(page.getByLabel('今天的目标')).toBeVisible()
  await page.getByRole('button', { name: '关闭杉团' }).click()
  await page.getByRole('link', { name: /作息目标/ }).click()
  await expect(page.getByLabel('目标入睡')).toBeVisible()
  await hub(page).click()
  await page.getByRole('link', { name: /运动目标/ }).click()
  await expect(page.getByRole('region', { name: '本周运动目标' })).toBeVisible()
  await hub(page).click()
  await page.getByRole('button', { name: /问问杉团/ }).click()
  await expect(page.getByRole('dialog', { name: 'AI 杉团' })).toBeVisible()
})
