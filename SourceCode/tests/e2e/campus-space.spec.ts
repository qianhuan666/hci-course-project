import { test, expect } from '@playwright/test'
import { routines } from '../../src/domain/studio'
import { defaultSite } from '../../src/domain/campusView'
test('16 个练习依动作切换校园，静景不加载三维资源', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const id of routines) {
    await page.goto('/#/move/studio?routine=' + id)
    const world = page.locator('[data-campus]')
    await expect(world).toHaveAttribute('data-campus', String(defaultSite[id]))
    await expect(world.locator('iframe')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
test('校园偏好随页面恢复，专注和训练独立保存', async ({ page }) => {
  const b = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/#/move/studio?routine=lift')
  await b('校园场景设置').click()
  await b('银杏广场').click()
  await b('轻量静景').click()
  await b('完成').click()
  await page.reload()
  await expect(page.locator('[data-campus]')).toHaveAttribute('data-campus', '10')
  await expect(page.locator('[data-campus]')).toHaveAttribute('data-camera-mode', 'light')
  await page.goto('/#/study')
  await b('开始学习').click()
  await expect(page.locator('[data-campus]')).toHaveAttribute('data-campus', '11')
  await expect(page.locator('[data-campus] iframe')).toHaveCount(1)
  await b('校园场景设置').click()
  await b('轻量静景').click()
  await b('完成').click()
  await expect(page.locator('[data-campus] iframe')).toHaveCount(0)
  await expect(page.getByRole('timer')).toBeVisible()
})

test('切换五种自习窗景和极简显示不创建新任务，退出后记住设置', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/study')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await b('开始学习').click()
  const url = p.url()
  await b('校园场景设置').click()
  for (const [room, id] of [
    ['图书馆自习', '11'],
    ['水杉林自习', '2'],
    ['紫霞湖自习', '4'],
    ['雪落南理', '6'],
    ['深夜自习', '11'],
  ] as const) {
    await b(room).click()
    await expect(p.locator('[data-campus]')).toHaveAttribute('data-campus', id)
  }
  await b('极简').click()
  await b('完成').click()
  const room = p.getByRole('region', { name: '学习专注页' })
  await expect(room).toHaveAttribute('data-display', '极简')
  await expect(p.locator('[data-campus]')).toHaveAttribute('data-sky', '深夜')
  await expect(p.getByRole('timer')).toBeVisible()
  await b('退出专注').click()
  await b('进入专注').click()
  await expect(room).toHaveAttribute('data-display', '极简')
  await expect(p).toHaveURL(url)
  await b('校园场景设置').click()
  await b('沉浸').click()
  await b('完成').click()
  await expect(room).toHaveAttribute('data-display', '沉浸')
})

test('间歇采叶先预览，开始才暂停，保存一次后回到原学习与窗景', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.clock.install({ time: new Date('2027-01-01T10:00:00+08:00') })
  await p.goto('/#/study')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('campus-health.snapshot')!))
  await b('开始学习').click()
  const task = p.url()
  await b('校园场景设置').click()
  await b('紫霞湖自习').click()
  await b('完成').click()
  await p.clock.fastForward(51 * 60000)
  await b('查看选择').click()
  const breakPanel = p.getByLabel('杉团校园练习')
  for (const name of ['肩颈放松', '校园唤醒', '水杉林采叶', '雪境呼吸'])
    await expect(breakPanel.getByRole('link', { name })).toBeVisible()
  await expect(breakPanel.getByRole('link', { name: '肩颈放松' })).toHaveAttribute(
    'href',
    /\/study\/stretch\?course=quick$/,
  )
  await breakPanel.getByRole('link', { name: '水杉林采叶' }).click()
  await expect(b('开始训练')).toBeVisible()
  expect((await state()).runtime.activeRef.kind).toBe('study')
  await b('开始训练').click()
  await expect(b('结束训练')).toBeVisible()
  await p.clock.fastForward(30000)
  await b('结束训练').click()
  await b('保存记录').click()
  await expect(p).toHaveURL(task)
  await b('继续学习').click()
  await expect(p.locator('[data-campus]')).toHaveAttribute('data-campus', '4')
  await expect(p.getByRole('timer')).toHaveText(/^00:51:0/)
  const s = await state()
  expect(s.activities).toHaveLength(1)
  expect(s.activities[0]).toMatchObject({ campus: 'leaves', status: 'confirmed', count: null })
  expect(s.breaks).toHaveLength(1)
  expect(s.activities[0].breakId).toBe(s.breaks[0].id)
  expect(s.breaks[0].confirmedAt).toBeTruthy()
})
test('杉团给出可拒绝的体感推荐，组合示范不计次', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/agent')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.getByLabel('告诉杉团').fill('想玩体感游戏')
  await b('发送给杉团').click()
  await p.getByRole('link', { name: '杉团模仿秀', exact: true }).click()
  await b('训练设置').click()
  await b('挑战').click()
  await b('完成').click()
  await expect(p.getByLabel('组合顺序').locator('span')).toHaveCount(3)
  await b('重看示范').click()
  await expect(p.getByText(/看杉团示范 · 双手举起/)).toBeVisible()
  await expect(p.getByText('0 次', { exact: true })).toBeVisible()
  await p.getByRole('link', { name: '返回', exact: true }).click()
  await expect(p).toHaveURL(/#\/agent$/)
  expect(
    await p.evaluate(
      () => JSON.parse(localStorage.getItem('campus-health.snapshot') ?? '{}').activities ?? [],
    ),
  ).toHaveLength(0)
})
test('和平园加载真实三维画面，晴日与落雪可以切换', async ({ page: p }) => {
  const errors: string[] = []
  p.on('pageerror', (error) => errors.push(error.message))
  await p.goto('/#/move/studio?routine=fruit')
  const world = p.locator('[data-campus="18"]')
  await expect(world).toHaveAttribute('data-weather', 'clear')
  await expect(world.locator('[data-render]')).toHaveAttribute('data-render', 'ready', {
    timeout: 20000,
  })
  await p.getByRole('button', { name: '校园场景设置' }).click()
  await p.getByRole('button', { name: '落雪', exact: true }).click()
  await expect(world).toHaveAttribute('data-weather', 'snow')
  expect(errors).toEqual([])
})
