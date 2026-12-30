import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-17T12:00:00+08:00') })
  await page.goto('/#/rest')
})
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const saved = (p: Page) =>
  p.evaluate(() => JSON.parse(localStorage.getItem('campus-health.snapshot')!))
async function failOneSave(p: Page) {
  await p.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'campus-health.snapshot') {
        Storage.prototype.setItem = original
        throw new DOMException('full', 'QuotaExceededError')
      }
      original.call(this, key, value)
    }
  })
}
test('午休切换屏幕尺寸、退出沉浸不重置计时，保存失败后可重试并保留感受', async ({ page: p }) => {
  const sizes = [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1366, 768],
  ] as const
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    const start = btn(p, '开始午休')
    await expect(start).toBeVisible()
    // The navigation swaps its desktop groups for mobile links after the resize event.
    await expect
      .poll(
        () =>
          start.evaluate((el) => {
            const rect = el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(rect.left + 14, rect.bottom - 2))
          }),
        { message: width + '×' + height },
      )
      .toBe(true)
  }
  await btn(p, '开始午休').click()
  await p.clock.fastForward(120000)
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    await expect(p.getByRole('timer')).toHaveText(/^00:1[78]:/)
    for (const name of ['退出沉浸', '暂停', '结束休息', '再休息 5 分钟'])
      await expect(btn(p, name)).toBeInViewport({ ratio: 1 })
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await btn(p, '退出沉浸').click()
  await expect(p.getByRole('navigation')).toBeVisible()
  await p.clock.fastForward(120000)
  await btn(p, '进入沉浸').click()
  await expect(p.getByRole('timer')).toHaveText(/^00:1[56]:/)
  await btn(p, '结束休息').click()
  await p.getByLabel('实际时长').fill('210')
  await btn(p, '精神多了').click()
  await failOneSave(p)
  await btn(p, '保存记录').click()
  await expect(p.getByRole('alert')).toContainText('尚未保存')
  await expect(p.getByLabel('实际时长')).toHaveValue('210')
  await expect(btn(p, '精神多了')).toHaveAttribute('aria-pressed', 'true')
  await btn(p, '保存记录').click()
  await expect(p).toHaveURL(/#\/today$/)
  const snapshot = await saved(p)
  expect(snapshot.activities).toHaveLength(1)
  expect(snapshot.activities[0].actualSec).toBe(210)
  expect(snapshot.checkIns[0]).toMatchObject({
    phase: 'after',
    answer: '精神多了',
    activityId: snapshot.activities[0].id,
  })
})
test('记录睡眠按醒来日求平均，缺失日期与午休不计入，日期进入节律视图', async ({ page: p }) => {
  for (const [from, to] of [
    ['2026-12-15T23:00', '2026-12-16T06:00'],
    ['2026-12-17T00:00', '2026-12-17T04:00'],
    ['2026-12-17T05:00', '2026-12-17T07:00'],
  ]) {
    await p.goto('/#/rest?panel=sleep')
    await p.getByLabel('入睡时间', { exact: true }).fill(from!)
    await p.getByLabel('醒来时间', { exact: true }).fill(to!)
    if (from === '2026-12-15T23:00') {
      await failOneSave(p)
      await btn(p, '保存作息').click()
      await expect(p.getByRole('alert')).toContainText('作息尚未保存')
      await expect(p.getByLabel('入睡时间', { exact: true })).toHaveValue(from)
    }
    await btn(p, '保存作息').click()
    await expect(p).toHaveURL(/#\/today$/)
  }
  await p.goto('/#/rest')
  const stats = p.getByRole('group', { name: '休息概览' })
  await expect(stats).toContainText('6小时30分')
  await expect(stats).toContainText('待记录')
  await p.getByRole('link', { name: '查看或补记 2026-12-16' }).click()
  await expect(p).toHaveURL(/day=2026-12-16/)
})
test('收尾失败不静音，保存成功后才熄灯，不产生睡眠', async ({ page: p }) => {
  await p.getByText('睡前收尾', { exact: true }).click()
  await p.getByLabel('留一句给明天').fill('回顾课本')
  const previous = await saved(p)
  await failOneSave(p)
  await btn(p, '结束今天').click()
  await expect(p.getByRole('alert')).toContainText('收尾尚未保存')
  expect(await saved(p)).toEqual(previous)
  await expect(p.getByLabel('留一句给明天')).toHaveValue('回顾课本')
  await btn(p, '结束今天').click()
  await expect(p.getByText('晚安，明天见', { exact: true })).toBeVisible()
  expect((await saved(p)).windDowns).toHaveLength(1)
  expect((await saved(p)).sleep).toHaveLength(0)
})
