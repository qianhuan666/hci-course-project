import { test, expect, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-17T14:00:00+08:00') })
  await page.goto('/#/study')
})
async function start(page: Page) {
  await page.getByText('开始学习', { exact: true }).click()
  await page.getByRole('button', { name: '退出专注' }).click()
  await expect(page.getByText('压力有点大')).toBeVisible()
  return page.url()
}

test('L05 计时与阅读取并集，切日、刷新和删除都不改动可见记录', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await start(page)
  await page.clock.fastForward(1200000)
  await page.getByText('使用回顾').click()
  await page.getByLabel('阅读开始').fill('2026-12-17T13:55')
  await page.getByLabel('阅读结束').fill('2026-12-17T14:15')
  await page.getByText('保存阅读').click()
  await expect(page.getByText(/补记新增 00:05:0/)).toBeVisible()
  await expect(page.getByRole('button', { name: /学习计时.*00:25:/ })).toBeVisible()
  await page.clock.fastForward(180000)
  await page.reload()
  const visible = page.getByRole('button', { name: /^学习页可见/ }).first()
  await visible.click()
  await expect(visible).toContainText('00:20:')
  await page.getByRole('button', { name: '前一天' }).click()
  await expect(visible).toContainText('未知')
  await page.getByRole('button', { name: '后一天' }).click()
  await page
    .getByRole('button', { name: /^学习计时/ })
    .first()
    .click()
  await page
    .getByRole('button', { name: /纸质阅读.*13:55.*14:15/ })
    .last()
    .click()
  await expect(page.getByText(/本人补记/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: '删除阅读', exact: true }).click()
  await page.getByText('确认删除阅读').click()
  await expect(page.getByText(/补记新增 00:00:00/)).toBeVisible()
  await expect(visible).toContainText('00:20:')
})

test('L08 压力来源仅在学习页显示，首页概括可撤回，便签独立保留', async ({ page }) => {
  await start(page)
  await page.getByText('压力有点大').click()
  await page.getByText('自定义', { exact: true }).click()
  await page.getByLabel('自定义原因').fill('私密原因甲')
  await page.getByLabel(/先留一句进度/).fill('读到第六页')
  const share = page.getByLabel(/今天首页只显示/)
  await expect(share).not.toBeChecked()
  await share.check()
  await page.getByText('只记下压力').click()
  const nav = page.getByRole('navigation')
  await nav.getByText('今天').click()
  await expect(page.getByText('今天有点学习压力')).toBeVisible()
  await expect(page.getByText('私密原因甲')).toHaveCount(0)
  await expect(page.getByText(/读到第六页/)).toBeVisible()
  await nav.getByText('学习').click()
  await page.getByRole('button', { name: '退出专注' }).click()
  await page.getByText(/我的压力记录/).click()
  await expect(page.getByText('私密原因甲')).toBeVisible()
  await page.getByLabel('首页展示状态').uncheck()
  await nav.getByText('今天').click()
  await expect(page.getByText('今天有点学习压力')).toHaveCount(0)
  await nav.getByText('学习').click()
  await page.getByRole('button', { name: '退出专注' }).click()
  await page.getByText(/我的压力记录/).click()
  await page.getByRole('button', { name: '删除压力记录', exact: true }).click()
  await page.getByText('确认删除压力记录').click()
  await page.reload()
  await page.getByRole('button', { name: '退出专注' }).click()
  await expect(page.getByText('压力有点大')).toBeVisible()
  await expect(page.getByText(/我的压力记录/)).toHaveCount(0)
  await page.getByText('压力有点大').click()
  await expect(page.getByLabel(/先留一句进度/)).toHaveValue('读到第六页')
  await page.getByText('今天先到这里').click()
  await expect(page.getByText(/已确认间歇 0 次/)).toBeVisible()
})

test('L08 不选原因也能退出呼吸并在短休后回到原任务', async ({ page }) => {
  const task = await start(page)
  await page.getByText('压力有点大').click()
  await page.getByText('呼吸引导').click()
  await page.getByText('退出引导').click()
  await expect(page).toHaveURL(task)
  await page.getByRole('button', { name: '退出专注' }).click()
  await page.getByText('压力有点大').click()
  await page.getByText('安静短休 1 分钟').click()
  await page.clock.fastForward(16000)
  await page.getByText('结束休息').click()
  await page.getByText('保存记录').click()
  await expect(page).toHaveURL(task)
  await expect(page.getByText(/我的压力记录/)).toHaveCount(0)
  await expect(page.getByText('继续学习', { exact: true })).toBeVisible()
})

test('L08 → 呼吸 → L07 摄像头未授权时可跳过并安全结束', async ({ page }) => {
  const task = await start(page)
  await page.getByText('压力有点大').click()
  await page.getByText('考试', { exact: true }).click()
  await page.getByText('呼吸引导').click()
  await page.getByText('试一个周期').click()
  await page.clock.fastForward(8100)
  await page.getByText('继续练习 5 个周期').click()
  await page.clock.fastForward(36100)
  await page.getByText('确认记录并返回学习').click()
  await page.getByText('肩颈放松', { exact: true }).click()
  await expect(page.getByLabel('选择课程')).toHaveValue('quick')
  await page.getByRole('button', { name: '站姿', exact: true }).click()
  const region = page.locator('[data-grove]')
  await page.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    })
  })
  await page.getByText('开启相机跟练').click()
  await expect(region).toContainText('未获得摄像头权限')
  await expect(region).toContainText('0 / 3 次')
  await page.getByText('跳过').click()
  await page.getByRole('button', { name: '结束', exact: true }).click()
  await expect(region).toContainText('00:00:00')
  await expect(region).toContainText('站姿')
  await page.getByText('放弃记录').click()
  await expect(page).toHaveURL(task)
  await page.reload()
  await page.getByRole('button', { name: '结束学习', exact: true }).click()
  await page.getByText('确认结束学习').click()
  await expect(page.getByText(/已确认间歇 1 次/)).toBeVisible()
})

test('L07 摄像头识别失败时可以重试或退出，不产生虚假练习记录', async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    })
  })
  await page.getByRole('link', { name: '肩颈放松', exact: true }).click()
  const region = page.locator('[data-grove]')
  await page.getByText('开启相机跟练').click()
  await expect(region).toContainText('未获得摄像头权限')
  await page.getByRole('button', { name: '继续', exact: true }).click()
  await expect(region).toContainText('未获得摄像头权限')
  await page.getByText('关闭相机 · 跟示范').click()
  await page.getByRole('button', { name: '继续', exact: true }).click()
  await page.clock.fastForward(22000)
  await expect(region).toContainText('双臂展开')
  await page.getByRole('button', { name: '暂停', exact: true }).click()
  await page.getByText('放弃本次练习').click()
  await expect(page).toHaveURL(/#\/study$/)
  await page.getByRole('link', { name: '肩颈放松', exact: true }).click()
  await expect(page.getByText('开启相机跟练')).toBeVisible()
  const stretches = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('campus-health.snapshot') ?? '{"activities":[]}').activities,
  )
  expect(stretches).not.toContainEqual(expect.objectContaining({ kind: 'stretch' }))
})

test('L07 夜间肩颈示范和坐姿提示采用深色背景，文字保持浅色', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-17T22:00:00+08:00'))
  await page.reload()
  await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', 'night')
  await page.getByRole('button', { name: '坐姿提示', exact: true }).click()
  const panel = page.getByRole('region', { name: '坐姿提示' })
  await expect(panel).toHaveCSS('background-image', 'none')
  await expect(panel).toHaveCSS('background-color', 'rgb(32, 42, 69)')
  await page.getByRole('button', { name: '关闭坐姿提示' }).click()
  await page.getByRole('link', { name: '肩颈放松', exact: true }).click()
  await page.getByRole('button', { name: '双臂展开' }).click()
  await expect(page.getByRole('img', { name: '双臂展开示范' })).toBeVisible()
  const title = page.locator('[data-grove] h1')
  await expect(title).toHaveCSS('color', 'rgb(255, 248, 237)')
  await expect(title.locator('..')).toHaveCSS('background-color', 'rgb(41, 52, 83)')
})

test('手机学习间歇进入快速放松，三段计时只保存一次并继续原学习', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const task = await start(page)
  await page.getByText('肩颈放松', { exact: true }).click()
  await expect(page.getByLabel('选择课程')).toHaveValue('quick')
  await expect(page.getByLabel('选择课程').locator('option')).toHaveCount(6)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.getByRole('button', { name: '开始引导' }).click()
  await page.clock.fastForward(61000)
  await expect(page.locator('[data-grove]')).toContainText('3 / 3 段完成')
  await page.getByText('保存记录').click()
  await page.getByRole('button', { name: '继续学习' }).click()
  await expect(page).toHaveURL(task)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const snapshot = JSON.parse(localStorage.getItem('campus-health.snapshot') ?? '{}')
        const items = snapshot.activities.filter((a: { kind: string }) => a.kind === 'stretch')
        return [
          items.length,
          items[0]?.actualSec,
          items[0]?.campusSession.courseId,
          snapshot.breaks.filter(
            (b: { id: string; confirmedAt: number }) => b.confirmedAt && b.id === items[0]?.breakId,
          ).length,
          snapshot.runtime.activeRef?.kind,
        ]
      }),
    )
    .toEqual([1, 60, 'quick', 1, 'study'])
})
