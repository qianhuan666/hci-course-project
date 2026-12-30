import { test, expect } from '@playwright/test'
import { scenario, at } from '../fixtures/scenario'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-17T21:00:00+08:00'))
  await page.route('**/api.open-meteo.com/**', (r) => r.abort())
})
test('健康中心和杉团都能打开报告，空白夜间窄屏支持补记并返回原周期', async ({ page }) => {
  await page.goto('/#/health')
  await page.getByRole('link', { name: /健康成长报告/ }).click()
  await page.getByRole('button', { name: '近 30 天' }).click()
  await expect(page.getByText('这段时间还没有相关记录')).toBeVisible()
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.getByRole('link', { name: '补记睡眠' }).click()
  await page.getByRole('button', { name: '保存作息' }).click()
  await expect(page.getByRole('button', { name: '近 30 天' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByText(/近 30 天记录了 1 晚睡眠/)).toBeVisible()
  await page.goto('/#/agent/review')
  await page.getByRole('link', { name: '健康成长报告' }).click()
  await expect(page.getByText('返回每日复盘')).toBeVisible()
})
test('从来源更正反馈和删除活动后，月度报告与原记录一致', async ({ page }) => {
  const ctx = scenario()
  ctx.send({ type: 'logWalk', start: at('10:00'), end: at('10:15') })
  ctx.send({
    type: 'checkIn',
    activityId: ctx.state.activities[0]!.id,
    phase: 'after',
    answer: '舒服些了',
  })
  await page.addInitScript(
    (snapshot) => localStorage.setItem('campus-health.snapshot', snapshot),
    JSON.stringify(ctx.state),
  )
  await page.goto('/#/today/report?days=30')
  const panel = page.getByRole('region', { name: '活动后的感受' })
  await panel.getByText(/其中 1 次感觉好些了/).click()
  await panel.getByText('查看与修改').click()
  await page.getByRole('button', { name: '修改结束后感受' }).click()
  await page.getByText('没变化', { exact: true }).click()
  await page.getByRole('link', { name: '返回成长报告' }).click()
  await expect(panel).toContainText('其中 0 次感觉好些了')
  await page.getByText('查看校园步行来源').click()
  await page.getByRole('region', { name: '校园步行' }).getByRole('link').click()
  await page.getByRole('button', { name: '删除记录', exact: true }).click()
  await page.getByText('确认删除记录').click()
  await expect(page.getByText('这段时间还没有相关记录')).toBeVisible()
  await expect(page.getByRole('button', { name: '近 30 天' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('补记步行返回报告，上一周期的感受独立展示', async ({ page }) => {
  const ctx = scenario()
  ctx.send({ type: 'logWalk', start: at('10:00') - 8 * 86400000, end: at('10:15') - 8 * 86400000 })
  ctx.send({
    type: 'checkIn',
    activityId: ctx.state.activities[0]!.id,
    phase: 'after',
    answer: '舒服些了',
  })
  await page.addInitScript(
    (snapshot) => localStorage.setItem('campus-health.snapshot', snapshot),
    JSON.stringify(ctx.state),
  )
  await page.goto('/#/today/report')
  await page.getByRole('link', { name: '补记步行' }).click()
  await page.getByText('保存步行', { exact: true }).click()
  await expect(page).toHaveURL(/today\/report/)
  await page.getByRole('region', { name: '活动感受' }).getByText('跳过', { exact: true }).click()
  const panel = page.getByRole('region', { name: '活动后的感受' })
  await expect(panel).toContainText('未填写感受')
  await panel.getByRole('button', { name: '上期' }).click()
  await expect(panel).toContainText('其中 1 次感觉好些了')
})
