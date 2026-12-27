import { test, expect, type Page } from '@playwright/test'
import { fakeCamera } from '../fixtures/camera'
const character = (p: Page) => p.locator('button:has(svg[data-pose])')
const chat = (p: Page) => p.getByRole('dialog', { name: 'AI 杉团' })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const close = async (p: Page) => {
  await button(p, '关闭杉团').click()
  await expect(chat(p)).toHaveCount(0)
}

test('手机页头和电脑侧栏的品牌图标只作展示，点击不会打开聊天', async ({ page }) => {
  await page.goto('/#/today')
  const logo = page.locator('header h1 img:visible, aside img:visible')
  await expect(logo).toHaveCount(1)
  await expect(logo.locator('..').locator('button, svg')).toHaveCount(0)
  expect(await logo.evaluate((img) => img.closest('button, a, [role="button"]') === null)).toBe(
    true,
  )
  await logo.click()
  await expect(chat(page)).toHaveCount(0)
  await expect(button(page, '和杉团聊天（可拖动）')).toBeVisible()
})

test('角色和气泡打开同一会话，无重播按钮，快捷问题只填入不发送', async ({ page }) => {
  const requests: string[] = []
  await page.route('**/chat/completions', (route) => {
    requests.push(route.request().url())
    return route.abort()
  })
  await page.goto('/#/today')
  const buddy = button(page, '和杉团聊天（可拖动）')
  await buddy.focus()
  await page.keyboard.press('Enter')
  await expect(chat(page)).toContainText('今天过得怎么样')
  await expect(chat(page).locator('textarea')).not.toBeFocused()
  await button(page, '查今日记录').click()
  await expect(chat(page)).toContainText('本机查询')
  await page.keyboard.press('Escape')
  await expect(buddy).toBeFocused()
  await page.getByRole('navigation').getByText('学习').click()
  await page.getByLabel('学习任务', { exact: true }).fill('第七章')
  await expect(button(page, '重播杉团动作')).toHaveCount(0)
  await character(page).locator('span').last().click()
  await expect(chat(page)).toContainText('本机查询')
  await button(page, '分析学习情况').click()
  await expect(chat(page).locator('textarea')).toHaveValue(/学习节奏/)
  await close(page)
  await expect(page.getByLabel('学习任务', { exact: true })).toHaveValue('第七章')
  for (const [label, chip] of [
    ['运动', '运动复盘'],
    ['休息', '睡眠分析'],
  ] as const) {
    await page.getByRole('navigation').getByText(label).click()
    await character(page).click()
    await expect(chat(page)).toContainText('本机查询')
    await button(page, chip).click()
    await expect(chat(page).locator('textarea')).not.toHaveValue('')
    await close(page)
  }
  expect(requests).toEqual([])
})

test('专注计时不被打断，横屏侧栏与竖屏全屏支持手机返回', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-17T12:00:00+08:00') })
  await page.goto('/#/study')
  await button(page, '开始学习').click()
  for (const [width, height] of [
    [390, 844],
    [700, 360],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height })
    await character(page).click()
    await expect(chat(page)).toContainText('学习辛苦啦')
    await expect(chat(page).locator('textarea')).not.toBeFocused()
    const box = await chat(page).boundingBox()
    if (width < height) expect(box!.width).toBe(width)
    else expect(box!.width).toBeLessThan(width)
    await page.clock.fastForward(21000)
    await chat(page).dispatchEvent('cancel', { cancelable: true })
    await expect(chat(page)).toHaveCount(0)
    await expect(character(page)).toBeFocused()
  }
  await expect(page.getByRole('timer')).toHaveText(/^00:01:/)
  await expect(button(page, '暂停学习')).toBeVisible()
})

test('午休倒计时在聊天中继续', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-17T12:00:00+08:00') })
  await page.goto('/#/rest')
  await page.getByLabel('午休时长').fill('1')
  await button(page, '开始午休').click()
  await character(page).click()
  await expect(chat(page)).toContainText('慢下来')
  await page.clock.fastForward(62000)
  await close(page)
  await expect(page.getByText('时间到了，慢慢起身')).toBeVisible()
})
test('普通运动进度在聊天中继续', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-17T12:00:00+08:00') })
  await page.goto('/#/move?exercise=run')
  await button(page, '开始运动').click()
  await character(page).click()
  await expect(chat(page)).toContainText('今天想活动一下吗')
  await page.clock.fastForward(70000)
  await close(page)
  await expect(page.getByRole('timer')).toHaveText(/^00:01:/)
})

test('视频计数打开聊天时释放相机，保留运动计时并等待手动恢复', async ({ page }) => {
  await fakeCamera(page)
  await page.route('**/src/adapters/vision.ts*', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: 'export async function openVision(){return {close(){},detect(){return []}}}',
    }),
  )
  await page.goto('/#/move?exercise=jumping-jack')
  await button(page, '开始运动').click()
  await button(page, '开启视频计数').click()
  await expect(button(page, '关闭摄像头')).toBeVisible()
  await character(page).click()
  await expect(chat(page)).toContainText('识别已暂停')
  await expect(page.locator('html')).toHaveAttribute('data-stopped', '1')
  await close(page)
  await expect(page.locator('html')).toHaveAttribute('data-calls', '1')
  await expect(button(page, '暂停')).toBeVisible()
  await button(page, '开启视频计数').click()
  await expect(page.locator('html')).toHaveAttribute('data-calls', '2')
})

test('关闭角色显示后无残留点击区，文字入口仍可用', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByLabel('在首页、学习、运动、休息页显示杉团').uncheck()
  await page.getByRole('navigation').getByText('学习').click()
  await expect(button(page, '和杉团聊天')).toHaveCount(0)
  await button(page, '请杉团帮我规划学习').click()
  await expect(chat(page)).toBeVisible()
})

test('呼吸引导中点击杉团，返回后仍在练习', async ({ page }) => {
  await page.goto('/#/rest?panel=breath')
  await button(page, '试一个周期').click()
  const stage = page.getByRole('region', { name: '呼吸节奏' })
  await stage.getByRole('button', { name: '和杉团聊天' }).click()
  await expect(chat(page)).toContainText('放松建议')
  await close(page)
  await expect(stage).toBeVisible()
})

test('拖动经过角色不打开聊天，空格键可打开，品牌文字仍返回首页', async ({ page }) => {
  await page.goto('/#/study')
  const role = character(page)
  await expect(role).toBeVisible()
  const box = (await role.boundingBox())!
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 18, y, { steps: 4 })
  await page.mouse.up()
  await expect(chat(page)).toHaveCount(0)
  await role.press('Space')
  await expect(chat(page)).toContainText('学习辛苦啦')
  await close(page)
  const brand = page.getByRole('link', { name: '校园健康管家' })
  if (await brand.isVisible()) {
    await brand.click()
    await expect(page).toHaveURL(/#\/today$/)
    await expect(chat(page)).toHaveCount(0)
  }
})

test('从坐姿提示进入聊天后，即使相机权限稍后获批也会释放相机', async ({ page }) => {
  await fakeCamera(page, 'delayed')
  await page.goto('/#/study')
  await button(page, '坐姿提示').click()
  await button(page, '开启摄像头').click()
  await expect(page.locator('html')).toHaveAttribute('data-calls', '1')
  await character(page).click()
  await expect(chat(page)).toContainText('识别已暂停')
  await page.evaluate(() => window.dispatchEvent(new Event('approve')))
  await expect(page.locator('html')).toHaveAttribute('data-stopped', '1')
  await close(page)
  await expect(button(page, '恢复提示')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-calls', '1')
})

test('首页悬浮杉团支持触摸与鼠标拖动，刷新保留位置，轻点进入聊天', async ({ page, isMobile }) => {
  await page.goto('/#/today')
  const buddy = button(page, '和杉团聊天（可拖动）')
  const frame = buddy.locator('..')
  await expect(buddy).toBeVisible()
  const box = async () => (await frame.boundingBox())!
  const before = await box()
  const header = (await page.locator('main header').first().boundingBox())!
  const inset = header.x + header.width - before.x - before.width
  expect(inset).toBeCloseTo(isMobile ? 0 : 68, 0)
  expect(before.y - header.y - header.height).toBeCloseTo(4, 0)
  expect(before.width).toBeCloseTo(
    isMobile ? Math.min(88, Math.max(68, page.viewportSize()!.width * 0.2)) : 104,
    0,
  )
  const x = before.x + before.width / 2,
    y = before.y + before.height / 2
  const dy = 1,
    dx = isMobile ? -90 : -118
  if (isMobile) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + dx, y: y + dy }],
    })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 6 })
    await page.mouse.up()
  }
  await expect.poll(async () => (await box()).x).toBeCloseTo(before.x + dx, 0)
  expect((await box()).y).toBeCloseTo(before.y + dy, 0)
  await expect(chat(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await page.reload()
  await expect(buddy).toBeVisible()
  expect((await box()).x).toBeCloseTo(before.x + dx, 0)
  expect((await box()).y).toBeCloseTo(before.y + dy, 0)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect.poll(async () => (await box()).y).toBeCloseTo(before.y + dy, 0)
  if (isMobile) await buddy.tap()
  else await buddy.click()
  await expect(chat(page)).toContainText('今天过得怎么样')
  await close(page)
  await buddy.press('ArrowRight')
  await expect.poll(async () => (await box()).x).toBeCloseTo(before.x + dx + 24, 0)
  await page.getByRole('navigation').getByText('学习').click()
  await expect(buddy).toHaveCount(0)
})
test('悬浮杉团拖到边缘或旋转屏幕后仍可操作，避开主导航', async ({ page }) => {
  await page.goto('/#/today')
  const buddy = button(page, '和杉团聊天（可拖动）')
  await expect(buddy).toBeVisible()
  const before = (await buddy.boundingBox())!
  await page.mouse.move(before.x + 30, before.y + 30)
  await page.mouse.down()
  await page.mouse.move(1, 1, { steps: 4 })
  await page.mouse.up()
  await expect(chat(page)).toHaveCount(0)
  for (const [width, height] of [
    [390, 844],
    [700, 360],
    [1280, 788],
  ] as const) {
    await page.setViewportSize({ width, height })
    const current = (await buddy.locator('..').boundingBox())!
    const nav = (await page.getByRole('navigation').boundingBox())!
    expect(current.x).toBeGreaterThan(width > 900 ? nav.x + nav.width : 0)
    expect(current.x).toBeLessThan(width > 900 ? 260 : 30)
    expect(current.y).toBeGreaterThan(0)
    expect(current.y).toBeLessThan(30)
    expect(current.y + current.height).toBeLessThan(width > 900 ? height : nav.y)
  }
  await buddy.click()
  await expect(chat(page)).toBeVisible()
})
