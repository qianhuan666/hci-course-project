import { test, expect, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-27T09:00:00+08:00') })
  await page.route('**/api.open-meteo.com/**', (r) =>
    r.fulfill({
      json: {
        current: {
          time: '2026-12-27T09:00',
          temperature_2m: 10,
          apparent_temperature: 8,
          weather_code: 61,
          precipitation: 0.4,
          wind_speed_10m: 10,
        },
      },
    }),
  )
  await page.goto('/#/today')
})
async function enable(page: Page) {
  const toggle = page.getByRole('button', { name: '健康概览' })
  await expect(page.getByText('为什么推荐')).toHaveCount(0)
  await toggle.click()
  const facts = page.getByRole('region', { name: '健康概览' })
  for (const row of ['学习节奏', '身体活动', '睡眠作息', '心情与精力', '休息情况'])
    await expect(facts).toContainText(row)
  await facts.getByLabel('在首页显示活动推荐').check()
  await toggle.click()
}
test('晨间精力经授权后可预览、撤回并只提前本次第一次提醒', async ({ page }) => {
  await enable(page)
  await page.getByText('晨间自评', { exact: true }).click()
  await page.getByRole('button', { name: '犯困', exact: true }).click()
  await page.getByLabel(/允许杉团用晨间/).check()
  await page.getByRole('navigation').getByText('学习').click()
  const apply = page.getByRole('button', { name: '首次 25 分钟' })
  await page.getByRole('button', { name: '保持原样', exact: true }).click()
  await page.reload()
  await expect(page.getByText('按所选间隔提醒。')).toBeVisible()
  await page.getByRole('button', { name: '撤回', exact: true }).click()
  await apply.click()
  await expect(page.getByText('预计 09:25 提醒')).toBeVisible()
  await page.getByRole('button', { name: '撤回', exact: true }).click()
  await expect(page.getByText('预计 09:50 提醒')).toBeVisible()
  await apply.click()
  await page.getByRole('button', { name: '开始学习', exact: true }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  await page.clock.fastForward(1500000)
  await page.getByText('查看选择').click()
  for (let i = 0; i < 2; i++) {
    await page.getByText('5 分钟后', { exact: true }).click()
    await page.clock.fastForward(300000)
    await page.getByText('查看选择').click()
  }
  await expect(page.getByText(/已延后两次/)).toBeVisible()
  const interval = await page.evaluate(
    () => JSON.parse(localStorage.getItem('campus-health.snapshot')!).preferences.intervalSec,
  )
  expect(interval).toBe(3000)
})
test('当天收起建议后刷新仍有效，次日恢复，关闭推荐后不再出现', async ({ page }) => {
  await enable(page)
  await page.getByText('这次不需要').click()
  await page.reload()
  await expect(page.getByText('恢复建议')).toBeVisible()
  await page.clock.fastForward(24 * 3600000)
  await expect(page.getByText('为什么推荐')).toBeVisible()
  await page.getByRole('button', { name: '健康概览' }).click()
  await page.getByLabel('在首页显示活动推荐').uncheck()
  await page.reload()
  await expect(page.getByRole('button', { name: '健康概览' })).toBeVisible()
  await expect(page.getByText('为什么推荐')).toHaveCount(0)
})
test('雨天解释建议并打开室内项目', async ({ page }) => {
  await enable(page)
  await expect(page.getByText('选一项室内运动', { exact: false })).toBeVisible()
  await page.getByText('为什么推荐').click()
  await expect(page.getByText(/校园天气为小雨/)).toBeVisible()
  await page.getByRole('button', { name: '去运动', exact: true }).click()
  await expect(page).toHaveURL(/#\/move$/)
  await expect(page.getByRole('button', { name: /深蹲/ }).first()).toBeVisible()
})
test('睡眠重叠时可查看对应的学习时段', async ({ page }) => {
  await page.getByText('专注学习').click()
  await page.getByLabel('学习任务').fill('核对数据')
  await page.getByRole('button', { name: '开始学习', exact: true }).click()
  await page.clock.fastForward(2700000)
  await page.getByRole('button', { name: '退出专注' }).click()
  await page.getByRole('button', { name: '结束学习', exact: true }).click()
  await page.getByText('确认结束学习').click()
  await page.goto('/#/sleep')
  await page.getByLabel('入睡时间').fill('2026-12-27T09:05')
  await page.getByLabel('醒来时间').fill('2026-12-27T09:40')
  await expect(page.getByText(/与学习任务「核对数据」的计时重叠/)).toBeVisible()
  await expect(page.getByText('保存作息')).toBeDisabled()
  await page.getByRole('link', { name: /查看学习计时/ }).click()
  await expect(page).toHaveURL(/study\/usage\?day=2026-12-27/)
})
