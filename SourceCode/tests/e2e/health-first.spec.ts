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

test('情绪支持可安静退出，日记手动填写，返回时保留对话', async ({ page }) => {
  await page.goto('/#/agent')
  await page.getByLabel('告诉杉团').fill('我最近压力很大')
  await page.getByRole('button', { name: '发送给杉团' }).click()
  const choices = page.getByRole('region', { name: '可选健康行动' })
  await choices.getByRole('link', { name: '写情绪日记' }).click()
  await expect(page.getByLabel('写给自己')).toHaveValue('')
  await page.getByRole('link', { name: '返回 AI 杉团' }).click()
  await choices.getByText('安静一会儿').click()
  await expect(choices).toHaveCount(0)
  await expect(page.getByText(/我会安静陪着你/)).toBeVisible()
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('campus-health.snapshot') ?? '{}').diary ?? [],
    ),
  ).toHaveLength(0)
})
test('呼吸练习可以独立确认并在复盘看到前后自评', async ({ page }) => {
  await page.goto('/#/agent')
  await page.getByRole('button', { name: '心情不太好' }).click()
  await page.getByRole('link', { name: '呼吸放松' }).click()
  await page.getByText('试一个周期', { exact: true }).click()
  await page.clock.setFixedTime(new Date('2026-12-17T09:00:08+08:00'))
  await page.getByText('开始前的感受').click()
  await page.getByRole('button', { name: '有点紧张' }).click()
  await page.getByText('继续练习 5 个周期').click()
  await page.clock.setFixedTime(new Date('2026-12-17T09:00:45+08:00'))
  await page.getByText('记录本次呼吸练习').click()
  await page.getByText('舒服些了', { exact: true }).click()
  await page.getByRole('link', { name: '返回 AI 杉团' }).click()
  await page.goto('/#/agent/review')
  await expect(page.getByText(/呼吸练习后/)).toContainText('有点紧张')
  await expect(page.getByText(/呼吸练习后/)).toContainText('舒服些了')
})
