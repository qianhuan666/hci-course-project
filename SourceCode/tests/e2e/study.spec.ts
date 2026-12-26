import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-17T14:00:00+08:00') })
  await page.goto('/#/today')
  await page.getByLabel('选择场景').selectOption('library')
  await page.getByRole('link', { name: '设置' }).click()
  await page.getByLabel('图书馆优先安静活动').check()
  await page.getByText('返回今天').click()
  await page.getByText('专注学习').click()
  await expect(page.getByText('南理工 · 图书馆 · 安静')).toBeVisible()
  await expect(page.locator('svg[data-pose="reading"]')).toBeVisible()
})

test('到点夹书签，做完这题后留便签，短休后回到学习任务', async ({ page }) => {
  await page.getByLabel('学习任务').fill('复习图论')
  await page.getByRole('button', { name: '45', exact: true }).click()
  await page.getByRole('button', { name: '开始学习' }).click()
  await expect(page.getByText('下次提醒 14:45')).toBeVisible()
  await page.clock.fastForward(45 * 60000)
  await expect(page.locator('svg[data-reminder=due]')).toBeVisible()
  await expect(page.getByText('现在休息')).toHaveCount(0)
  await page.getByText('查看选择').click()
  await page.getByText('做完这题', { exact: true }).click()
  await expect(page.getByText('现在休息')).toHaveCount(0)
  await page.reload()
  await page.getByText('这题做完了').click()
  await page.getByLabel('进度便签').fill('核对邻接表')
  await page.getByRole('button', { name: '1 分钟', exact: true }).click()
  await page.getByText('离屏短休 1 分钟').click()
  await expect(page.getByText('放下手机', { exact: false })).toBeVisible()
  await page.clock.fastForward(60000)
  await expect(page.getByText('计时已结束')).toBeVisible()
  await expect(page.getByText(/计时中/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: '暂停' })).toHaveCount(0)
  await page.getByText('结束休息').click()
  await page.getByText('保存记录').click()
  await expect(page.getByText('接着做 · 核对邻接表')).toBeVisible()
  await page.getByText('继续学习', { exact: true }).click()
  await page.getByRole('button', { name: '退出专注' }).click()
  await expect(page.getByLabel('进度便签')).toHaveValue('核对邻接表')
  await expect(page.getByText('下次提醒 15:31')).toBeVisible()
})

test('短休超时后可再休息一分钟，保存后能在首页查看同一间歇', async ({ page }) => {
  await page.getByLabel('学习任务').fill('复习图论')
  await page.getByRole('button', { name: '开始学习' }).click()
  await page.getByRole('button', { name: '退出专注' }).click()
  await page.getByText('离屏短休 3 分钟').click()
  await page.clock.fastForward(181000)
  await expect(page.getByText('计时已结束')).toBeVisible()
  await page.getByText('再休息 1 分钟').click()
  await expect(page.getByText(/计时中/)).toBeVisible()
  await page.clock.fastForward(60000)
  await page.getByText('结束休息').click()
  await page.getByText('保存记录').click()
  await page.getByRole('button', { name: '结束学习', exact: true }).click()
  await page.getByText('确认结束学习').click()
  await page.getByText('学习间歇', { exact: true }).click()
  const details = page.getByRole('region', { name: '今日学习间歇' })
  await expect(details).toContainText('复习图论')
  await expect(details).toContainText('离屏短休')
  await expect(details).toContainText('00:04:00')
  await expect(details).toContainText('应用计时')
})

test('自定义间隔，起身暂停，静音后可恢复提醒', async ({ page }) => {
  await page.getByLabel('休息提醒间隔').fill('1')
  await page.getByLabel('我正坐着').check()
  await page.getByText('开始学习', { exact: true }).click()
  await page.getByText(/本段坐着/).click()
  await page.clock.fastForward(60000)
  await expect(page.getByText('现在休息')).toHaveCount(0)
  await page.getByText('继续学习', { exact: true }).click()
  await page.clock.fastForward(60000)
  await page.getByText('查看选择').click()
  await page.getByText('5 分钟后', { exact: true }).click()
  await expect(page.getByText('下次提醒 14:07')).toBeVisible()
  await page.clock.fastForward(300000)
  await page.getByText('查看选择').click()
  await page.getByText('本次静音').click()
  await page.getByText('恢复提醒').click()
  await expect(page.getByText('下次提醒 14:08')).toBeVisible()
  await page.getByRole('button', { name: '退出专注' }).click()
  await page.getByRole('navigation').getByText('学习').click()
  await expect(page.getByText('暂停学习')).toBeVisible()
})

test('学习准备页在手机横竖屏和电脑上都能直接开始学习，切换布局保留设置', async ({ page }) => {
  const start = page.getByRole('button', { name: '开始学习', exact: true })
  const task = page.getByLabel('学习任务')
  const interval = page.getByLabel('休息提醒间隔')
  await expect(page.getByRole('group', { name: '今日学习概览' })).toBeVisible()
  await task.fill('复习数据结构')
  await interval.fill('181')
  await expect(start).toBeDisabled()
  await interval.fill('35')
  await expect(page.getByText('预计 14:35 提醒')).toBeVisible()
  await interval.blur()
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [360, 640],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1024, 768],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height })
    await expect
      .poll(
        () =>
          start.evaluate((button) => {
            const rect = button.getBoundingClientRect()
            const bottom = document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 2)
            return document.documentElement.scrollWidth <= innerWidth && button.contains(bottom)
          }),
        { message: `开始按钮在 ${width}×${height} 首屏内可用，页面无横向溢出` },
      )
      .toBe(true)
  }
  await expect(task).toHaveValue('复习数据结构')
  await start.click()
  await expect(page.getByRole('region', { name: '学习专注页' })).toContainText('下次提醒 14:35')
})
