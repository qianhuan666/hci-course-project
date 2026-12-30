import { expect, test, type Page } from '@playwright/test'
import { fakeCamera } from '../fixtures/camera'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function start(page: Page, exercise: string) {
  await page.goto('/#/move?exercise=' + exercise)
  await button(page, '开始运动').click()
  await expect(page.getByRole('navigation')).toHaveCount(0)
}
test('手机横竖屏与电脑共用计时和操作，退出沉浸后仍在计时', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-17T14:00:00+08:00') })
  await start(page, 'run')
  await page.clock.fastForward(123000)
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height })
    await expect(page.getByRole('timer')).toHaveText(/^00:02:/)
    for (const label of ['暂停', '结束运动', '退出沉浸', '开启计步'])
      await expect(button(page, label)).toBeInViewport({ ratio: 1 })
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight,
      ),
    ).toBe(true)
  }
  await button(page, '退出沉浸').click()
  await expect(page.getByRole('navigation')).toBeVisible()
  await page.clock.fastForward(60000)
  await button(page, '进入沉浸').click()
  await expect(page.getByRole('timer')).toHaveText(/^00:03:/)
  await button(page, '结束运动').click()
  await button(page, '返回计时').click()
  await button(page, '继续').click()
  await expect(button(page, '暂停')).toBeVisible()
})

test('手机未提供有效运动信号时，保存时长并保留步数为空', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'DeviceMotionEvent', { configurable: true, value: class {} })
  })
  await start(page, 'walk')
  await button(page, '开启计步').click()
  await page.evaluate(() => {
    window.dispatchEvent(new Event('devicemotion'))
  })
  await expect(page.getByText(/正在等待手机运动信号/)).toBeVisible()
  await button(page, '结束运动').click()
  await expect(page.getByText('本次仅记录运动时长，未采集到步数。')).toBeVisible()
  await button(page, '保存记录').click()
  await expect(page).toHaveURL(/#\/today$/)
  const raw = await page.evaluate(() => localStorage.getItem('campus-health.snapshot')!)
  expect(JSON.parse(raw).activities[0].count).toBeNull()
})

test('相机未授权时保留计时，次数保持未采集，保存失败可核对并重试', async ({ page }) => {
  await fakeCamera(page, 'denied')
  await start(page, 'jumping-jack')
  await expect(page.locator('html')).not.toHaveAttribute('data-calls')
  await button(page, '开启视频计数').click()
  await expect(page.getByText(/未获得摄像头权限/)).toBeVisible()
  await button(page, '结束运动').click()
  await expect(page.getByText('视频计数')).toHaveCount(0)
  await page.getByText('修改运动记录').click()
  const field = page.getByLabel('实际时长')
  await field.fill('150')
  await expect(page.getByText('50%')).toBeVisible()
  await page.evaluate(() => {
    const save = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'campus-health.snapshot') {
        Storage.prototype.setItem = save
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      }
      save.call(this, key, value)
    }
  })
  await button(page, '保存记录').click()
  await expect(page.getByRole('alert')).toContainText('记录尚未保存')
  await expect(field).toHaveValue('150')
  await expect(page.getByText('完成运动啦！')).toHaveCount(0)
  await button(page, '保存记录').click()
  await expect(page.getByText('完成运动啦！')).toBeVisible()
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem('campus-health.snapshot')!).activities,
  )
  expect(saved).toHaveLength(1)
  expect(saved[0]).toMatchObject({ actualSec: 150, count: null, exercise: 'jumping-jack' })
})

test('开合跳展示骨架，丢失目标提示调整，暂停和退出释放相机并累计次数', async ({ page }) => {
  await fakeCamera(page)
  await page.route('**/src/adapters/vision.ts*', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
export async function openVision(){return {close(){},detect(){
 const state=document.documentElement.dataset.jump
 if(state==='lost')return []
 const open=state==='open'
 const points=Array.from({length:33},()=>({x:0.5,y:0.5,visibility:1}))
 for(const [i,x,y] of [[11,.4,.35],[12,.6,.35],[15,.27,open ? .15 : .5],[16,.73,open ? .15 : .5],[27,open ? .27 : .46,.8],[28,open ? .73 : .54,.8]])points[i]={x,y,visibility:1}
 return points
}}}`,
    }),
  )
  await start(page, 'jumping-jack')
  const camera = button(page, '开启视频计数')
  const root = page.locator('html')
  const pose = (name: string) =>
    page.evaluate((name) => {
      document.documentElement.dataset.jump = name
    }, name)
  await camera.click()
  await expect(page.getByText('准备开合跳')).toBeVisible()
  const skeleton = page
    .getByRole('region', { name: '自动动作识别' })
    .locator('svg:has(circle[data-focus-joint])')
  await expect(skeleton).toBeVisible()
  await expect(skeleton.locator('line')).toHaveCount(12)
  await pose('lost')
  await expect(page.getByText(/请调整位置/)).toBeVisible()
  for (const n of [1, 2]) {
    await pose('ready')
    await expect(page.getByText('准备开合跳')).toBeVisible()
    await pose('open')
    await expect(page.getByText(/已打开/)).toBeVisible()
    await pose('ready')
    await expect(page.getByText(n + ' 次', { exact: true })).toBeVisible()
    if (n === 1) {
      await button(page, '暂停').click()
      await expect(root).toHaveAttribute('data-stopped', '1')
      await button(page, '继续').click()
      await expect(root).toHaveAttribute('data-calls', '1')
      await camera.click()
    }
  }
  await button(page, '退出沉浸').click()
  await expect(root).toHaveAttribute('data-stopped', '2')
  await button(page, '进入沉浸').click()
  await button(page, '结束运动').click()
  await expect(page.getByText('2 次')).toBeVisible()
  await button(page, '保存记录').click()
  const raw = await page.evaluate(() => localStorage.getItem('campus-health.snapshot')!)
  expect(JSON.parse(raw).activities[0]).toMatchObject({ count: 2, countSource: 'pose' })
  expect(raw).not.toMatch(/"landmarks"|"points"|"frame"/)
})
