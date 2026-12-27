import { expect, test } from '@playwright/test'

test('滚动时各入口实际接收点击，返回顶部恢复，收起和恢复入口互斥', async ({ page, isMobile }) => {
  await page.clock.setFixedTime(new Date('2026-12-27T14:00:00+08:00'))
  await page.goto('/#/today')
  const buddy = page.getByRole('button', { name: '和杉团聊天（可拖动）' })
  const text = page.getByRole('button', { name: /问问杉团/ })
  await expect(text).toHaveCount(0)
  for (const width of isMobile ? [320, 360, 390] : [1366]) {
    await page.setViewportSize({ width, height: isMobile ? 844 : 768 })
    await expect(buddy).toBeVisible()
    const before = (await buddy.boundingBox())!
    for (const name of ['健康趋势', '休息一下', '补记睡眠']) {
      const link = page.getByRole('link', { name, exact: true })
      await link.evaluate(
        (el, y) => {
          const box = el.getBoundingClientRect()
          window.scrollBy(0, box.y + box.height / 2 - y)
        },
        before.y + before.height / 2,
      )
      await expect
        .poll(() =>
          link.evaluate((el) => {
            const b = el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
          }),
        )
        .toBe(true)
      await link.click({ trial: true })
    }
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect.poll(async () => (await buddy.boundingBox())?.width).toBe(before.width)
  }
  await buddy.click()
  await page.getByRole('button', { name: '查近七天' }).click()
  const chat = page.getByRole('dialog')
  await expect(chat.getByText(/这段时间还没有记录/)).toHaveCount(2)
  await page.getByRole('button', { name: '收起悬浮杉团' }).click()
  await expect(buddy).toHaveCount(0)
  await text.click()
  await expect(chat.getByText('上个周期')).toBeVisible()
  await page.getByRole('button', { name: '关闭杉团' }).click()
  await page.getByRole('button', { name: '恢复悬浮杉团' }).click()
  await expect(text).toHaveCount(0)
  await expect(buddy).toBeVisible()
})
test('休息按时段首次选择，手动切换跨午夜保留', async ({ page }) => {
  const at = (time: string) => new Date('2026-12-27T' + time + ':00+08:00')
  const active = page.getByRole('group', { name: '休息方式' }).locator('[aria-current=page]')
  for (const [time, id] of [
    ['05:59', 'close'],
    ['06:00', 'sleep'],
    ['09:59', 'sleep'],
    ['10:00', 'nap'],
    ['14:29', 'nap'],
    ['14:30', 'breath'],
    ['20:29', 'breath'],
    ['20:30', 'close'],
  ] as const) {
    await page.clock.setFixedTime(at(time))
    await page.goto('/?time=' + time + '#/rest')
    await expect(active).toHaveAttribute('href', '#/rest?panel=' + id)
  }
  await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', 'night')
  await page.getByRole('link', { name: /午休小憩/ }).click()
  await page.clock.setFixedTime(new Date('2026-12-28T00:10:00+08:00'))
  await expect(
    page
      .getByText(/明天|今天/)
      .filter({ hasText: /00:30/ })
      .first(),
  ).toBeVisible()
  await expect(active).toHaveAttribute('href', '#/rest?panel=nap')
})
test('学习规划保留草稿和间隔，横屏计时可隐藏和唤回操作', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-27T14:00:00+08:00') })
  await page.goto('/#/study')
  const task = page.locator('#study-task')
  await task.fill('复习线性代数')
  const minutes = page.getByRole('button', { name: '25', exact: true })
  await minutes.click()
  await page.getByRole('button', { name: '请杉团帮我规划学习' }).click()
  await expect(page.getByLabel('学习内容')).toHaveValue('复习线性代数')
  await page.getByRole('button', { name: '关闭杉团' }).click()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(task).toHaveValue('复习线性代数')
  await expect(minutes).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: '开始学习' }).click()
  const room = page.getByRole('region', { name: '学习专注页' })
  await expect(room.getByRole('progressbar')).toBeVisible()
  await page.getByRole('button', { name: '自动隐藏控制栏' }).click()
  await page.clock.fastForward(7000)
  await expect(room).toHaveAttribute('data-idle', 'true')
  await room.getByRole('timer').click()
  await expect(room).toHaveAttribute('data-idle', 'false')
})
