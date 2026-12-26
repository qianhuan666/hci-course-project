import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-17T14:00:00+08:00') })
  await page.goto('/#/study')
  await page.getByLabel('学习任务').fill('数据结构'.repeat(20))
  await page.getByRole('button', { name: '开始学习' }).click()
})

test('旋转和切换屏幕保留同一计时，横竖屏操作均在视口内', async ({ page }) => {
  const focus = page.getByRole('region', { name: '学习专注页' })
  await expect(focus).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.getByLabel('进度便签')).toHaveCount(0)
  await page.clock.fastForward(143000)
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height })
    const timer = focus.getByRole('timer')
    await expect(timer).toHaveText(/^00:02:/)
    const clock = (await timer.boundingBox())!
    const buddy = (await focus.locator('svg[data-pose="reading"]').boundingBox())!
    if (width > height) expect(clock.x + clock.width).toBeLessThan(buddy.x)
    else expect(clock.y + clock.height).toBeLessThan(buddy.y)
    await expect(page.getByText('横放手机体验更佳')).toBeVisible({ visible: width < height })
    for (const name of ['坐姿提示', '我正坐着', '有点累', '暂停学习', '结束学习']) {
      await expect(focus.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
    }
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight,
      ),
    ).toBe(true)
  }
})

test('退出专注继续计时，暂停冻结时间，取消结束保留任务，确认后查看小结', async ({ page }) => {
  const focus = page.getByRole('region', { name: '学习专注页' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const timer = page.getByRole('timer')
  await button('退出专注').click()
  await page.getByLabel('进度便签').fill('从二叉树开始')
  await page.clock.fastForward(65000)
  await button('进入专注').click()
  await expect(timer).toHaveText(/^00:01:/)
  await button('暂停学习').click()
  await expect(focus).toHaveAttribute('data-mood', 'pause')
  const paused = await timer.innerText()
  await page.clock.fastForward(120000)
  await expect(timer).toHaveText(paused)
  await button('继续学习').click()
  await button('结束学习').click()
  await button('取消').click()
  await expect(focus).toHaveAttribute('data-mood', 'read')
  await button('结束学习').click()
  await button('确认结束学习').click()
  await expect(focus).toHaveCount(0)
  await expect(page.getByRole('navigation')).toBeVisible()
  await expect(page.getByText('本次学习小结')).toBeVisible()
})

test('专注页切换全屏，退出专注时恢复窗口', async ({ page }) => {
  const full = page.getByRole('button', { name: '全屏', exact: true })
  if (await page.evaluate(() => document.fullscreenEnabled)) {
    await full.click()
    await expect(page.getByRole('button', { name: '退出全屏' })).toBeVisible()
    await page.getByRole('button', { name: '退出专注' }).click()
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  } else await expect(full).toHaveCount(0)
})
test('横屏到点后可收起提醒，短休设置可返回计时', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await page.clock.fastForward(51 * 60000)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('查看选择').click()
  await page.keyboard.press('Escape')
  await button('查看选择').click()
  await button('现在休息').click()
  await page.keyboard.press('Escape')
  await button('查看选择').click()
  await button('现在休息').click()
  await button('继续学习').click()
  await expect(page.getByRole('timer')).toHaveText(/^00:51:/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
