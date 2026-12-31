import { test, expect } from '@playwright/test'
test('杉境四个入口可见，唤醒支持跳过、暂停和保存一次', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/rest/grove')
  for (const name of ['杉境舒展', '雪境呼吸', '校园唤醒', '体感漫步'])
    await expect(p.getByRole('link', { name: new RegExp(name) })).toBeVisible()
  await p.getByRole('link', { name: /校园唤醒/ }).click()
  const button = (name: string) => p.getByRole('button', { name, exact: true })
  await button('开始引导').click()
  await p.waitForTimeout(1250)
  await button('暂停').click()
  await button('继续').click()
  await button('跳过').click()
  await button('结束').click()
  await button('保存记录').click()
  await expect(p.getByRole('heading', { name: '已保存' })).toBeVisible()
  expect(
    await p.evaluate(
      () =>
        JSON.parse(localStorage.getItem('campus-health.snapshot')!).activities.filter(
          (a: { campusSession: unknown }) => a.campusSession,
        ).length,
    ),
  ).toBe(1)
})
test('紫霞湖自动游览不记录运动，雪景可退回轻量', async ({ page: p }) => {
  await p.goto('/#/move/walk-scene')
  await p.getByRole('button', { name: /自动游览/ }).click()
  await expect(p.getByText(/已切换轻量景|紫霞湖 · 雪落南理|紫霞湖 · 静景/)).toBeVisible({
    timeout: 20000,
  })
  await p.getByRole('button', { name: '结束', exact: true }).click()
  await expect(p.getByText('自动游览不计入运动记录。')).toBeVisible()
  await expect(p.getByRole('button', { name: '保存记录' })).toHaveCount(0)
})

import { fakeCamera } from '../fixtures/camera'
test('呼吸节奏、静音预览及自然模式不申请摄像头', async ({ page: p }) => {
  await fakeCamera(p)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/rest/breathe?scene=snow')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await b('3 分钟').click()
  await expect(p.getByText(/25 轮引导/)).toBeVisible()
  await b('试播一轮').click()
  await b('自然呼吸').click()
  await b('开始引导').click()
  await p.waitForTimeout(1300)
  await b('结束').click()
  await b('保存记录').click()
  await expect(p.getByRole('heading', { name: '已保存' })).toBeVisible()
  await expect(p.locator('html')).not.toHaveAttribute('data-calls')
})
test('相机被拒可恢复仅计时，手机横屏没有横向溢出', async ({ page: p }) => {
  await fakeCamera(p, 'denied')
  await p.setViewportSize({ width: 844, height: 390 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/move/walk-scene')
  await p.getByRole('button', { name: '开启相机踏步' }).click()
  await expect(p.getByText(/相机不可用/)).toBeVisible()
  await p.getByRole('button', { name: /关闭相机.*仅计时/ }).click()
  await p.getByRole('button', { name: '继续', exact: true }).click()
  await expect(p.getByText(/画面跟随时间前进/)).toBeVisible()
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(844)
})
test('舒展可切换组合课与小空间跟练', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/study/stretch?course=desk')
  await p.getByLabel('选择课程').selectOption('back')
  await p.getByText(/查看动作/).click()
  await expect(p.getByRole('button', { name: 'Y-T-W 舒展' })).toBeVisible()
  await p.getByRole('button', { name: '小空间' }).click()
  await expect(p.getByRole('button', { name: 'Y-T-W 舒展' })).toHaveCount(0)
})
