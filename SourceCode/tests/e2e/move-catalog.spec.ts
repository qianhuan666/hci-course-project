import { expect, test } from '@playwright/test'
import { fakeCamera } from '../fixtures/camera'
import { lessons, routines } from '../../src/domain/studio'

test('首页显露四类并直达四个游戏，不申请摄像头', async ({ page }) => {
  await fakeCamera(page)
  await page.goto('/#/move')
  const tabs = page.getByRole('group', { name: '运动分类' })
  await expect(tabs.getByRole('button')).toHaveText([
    '常规运动4 项',
    '校园轻运动12 个动作',
    '趣味体感4 个游戏',
    '杉团陪练4 种体验',
  ])
  for (const id of ['leaves', 'fruit', 'copy', 'beat'] as const) {
    await tabs.getByRole('button', { name: /趣味体感/ }).click()
    await expect(page.getByRole('button', { name: '开始运动' })).toHaveCount(0)
    await page.getByRole('link', { name: new RegExp(lessons[id][0]) }).click()
    await expect(page.getByRole('button', { name: lessons[id][0], exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.locator('html')).not.toHaveAttribute('data-calls')
    await page.getByRole('link', { name: '返回运动' }).click()
  }
})
test('校园轻运动展示全部项目和提踵限制，无效链接仍可浏览', async ({ page }) => {
  await page.goto('/#/move')
  await page.getByRole('button', { name: /校园轻运动/ }).click()
  const panel = page.getByRole('region', { name: '校园轻运动' })
  for (const id of routines.filter((id) => lessons[id][1] !== '趣味挑战')) {
    await expect(panel.getByRole('link', { name: new RegExp(lessons[id][0]) })).toHaveAttribute(
      'href',
      '#/move/studio?routine=' + id,
    )
  }
  await panel.getByRole('link', { name: /站姿提踵/ }).click()
  await expect(page.getByRole('button', { name: '开启相机' })).toHaveCount(0)
  await page.goto('/#/move/studio?routine=invalid')
  await page.reload()
  await expect(page.getByRole('button', { name: '坐姿抬臂', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('返回恢复筛选、位置和时长，指定项目优先', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 684 })
  await p.goto('/#/move?exercise=run')
  const tabs = p.getByRole('group', { name: '运动分类' })
  const squat = p.getByRole('button', { name: /深蹲.*视频计数/ })
  await squat.click()
  await p.getByLabel('计划时长（分钟）').fill('9')
  await tabs.getByText('校园轻运动').click()
  const filter = p.getByRole('group', { name: '动作场景' })
  await filter.getByText('宿舍').click()
  await expect(p.getByRole('link', { name: /坐姿抬臂/ })).toHaveCount(0)
  const project = p.getByRole('link', { name: /原地踏步/ })
  await project.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const top = await p.evaluate(() => scrollY)
  expect(top).toBeGreaterThan(0)
  await project.click()
  await expect(p.getByRole('button', { name: '原地踏步', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await p.getByRole('link', { name: '返回运动' }).click()
  await expect(filter.getByText('宿舍')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => p.evaluate(() => scrollY)).toBeCloseTo(top, 0)
  await tabs.getByText('常规运动').click()
  await expect(p.getByLabel('计划时长（分钟）')).toHaveValue('9')
  await expect(squat).toHaveAttribute('aria-pressed', 'true')
  await tabs.getByText('杉团陪练').click()
  await p.getByRole('link', { name: /杉团分身/ }).click()
  await expect(p).toHaveURL(/move\/mirror/)
  await p.goBack()
  await expect(tabs.getByRole('button', { name: /杉团陪练/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await p.goto('/#/move?exercise=jumping-jack')
  await expect(p.getByRole('button', { name: /开合跳.*视频计数/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})
test('无传感器时显示仅计时，横竖屏均可见分类', async ({ page: p }) => {
  await p.addInitScript(() =>
    Object.defineProperty(window, 'DeviceMotionEvent', { configurable: true, value: undefined }),
  )
  await p.goto('/#/move')
  const tabs = p.getByRole('group', { name: '运动分类' })
  await expect(
    p.getByRole('group', { name: '运动方式' }).getByRole('button', { name: /步行/ }),
  ).toContainText('仅计时')
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [768, 1024],
    [1280, 720],
  ] as const) {
    await p.setViewportSize({ width, height })
    await p.evaluate(() => window.scrollTo(0, 0))
    await expect(tabs).toBeInViewport({ ratio: 1 })
    for (const name of ['常规运动', '校园轻运动', '趣味体感', '杉团陪练']) {
      await tabs.getByRole('button', { name: new RegExp(name) }).click()
      expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      )
    }
  }
})

test('杉团推荐离线也能用，成长报告和项目返回保留分类与关闭选择', async ({ page: p }) => {
  await fakeCamera(p)
  await p.goto('/#/move')
  await p.getByLabel('选择场景').selectOption('library')
  const card = p.getByRole('region', { name: '杉团今日推荐' })
  await expect(card).toContainText('坐姿抬臂')
  await p.getByRole('button', { name: /趣味体感/ }).click()
  await p.evaluate(() =>
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }),
  )
  await card.getByRole('link', { name: '查看推荐项目' }).click()
  await expect(p.getByRole('button', { name: '坐姿抬臂', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(p.locator('html')).not.toHaveAttribute('data-calls')
  await p.getByRole('link', { name: '返回运动' }).click()
  await card.getByRole('button', { name: '本次不再推荐' }).click()
  await expect(card).toHaveCount(0)
  await p.getByRole('link', { name: /杉团成长记/ }).click()
  await expect(p.getByRole('region', { name: '杉团成长记' })).toBeInViewport()
  await p.getByRole('link', { name: '返回运动' }).click()
  await expect(
    p.getByRole('group', { name: '运动分类' }).getByRole('button', { name: /趣味体感/ }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(card).toHaveCount(0)
})
