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
