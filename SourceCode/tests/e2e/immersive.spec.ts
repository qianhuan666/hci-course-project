import { expect, test, type Page } from '@playwright/test'
import { fakeCamera } from '../fixtures/camera'

async function checkScreen(p: Page, action: string) {
  const world = p.locator('[data-immersive] [data-place]')
  await expect(world).toHaveCount(1)
  const { width, height } = p.viewportSize()!
  await expect.poll(() => world.boundingBox()).toEqual({ x: 0, y: 0, width, height })
  const button = p.getByRole('button', { name: action, exact: true })
  await expect(button).toBeInViewport({ ratio: 1 })
  expect(
    await button.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return el.contains(
        document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
      )
    }),
  ).toBe(true)
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
}
test('运动和肩颈预览及练习铺满窗口，呼吸和专注不套用运动布局', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  for (const [route, start, finish] of [
    ['study/stretch', '开始引导', '结束'],
    ['study/wake', '开始引导', '结束'],
    ['move/walk-scene', '仅计时健走', '结束'],
    ['move/studio?routine=copy', '开始训练', '结束训练'],
  ] as const) {
    await p.goto('/#/' + route)
    await checkScreen(p, start)
    await p.getByRole('button', { name: start, exact: true }).click()
    await checkScreen(p, finish)
    await p.evaluate(() => localStorage.clear())
    await p.goto('about:blank')
  }
  await p.goto('/#/rest/breathe?scene=snow')
  await expect(p.locator('[data-grove] [data-place]')).toBeVisible()
  await expect(p.locator('[data-immersive]')).toHaveCount(0)
  await p.goto('/#/study')
  await p.getByRole('button', { name: '开始学习', exact: true }).click()
  await expect(p.getByRole('timer')).toBeVisible()
  await expect(p.locator('[data-immersive]')).toHaveCount(0)
})
test('拖动相机小窗后横竖屏切换，仍在舞台内且可操作', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await fakeCamera(p)
  await p.route('**/adapters/vision.ts*', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: 'export async function openVision(){return {close(){},detect(){return []}}}',
    }),
  )
  await p.goto('/#/move/studio?routine=leaves')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await b('开启相机').click()
  const mirror = p.locator('[data-mirror] video').locator('..')
  await expect(mirror).toBeVisible()
  const rect = (await mirror.boundingBox())!
  await p.mouse.move(rect.x + 12, rect.y + 14)
  await p.mouse.down()
  await p.mouse.move(rect.x + 63, rect.y + 87, { steps: 3 })
  await p.mouse.up()
  expect((await mirror.boundingBox())!.x).toBeGreaterThan(rect.x + 30)
  for (const [width, height] of [
    [740, 360],
    [360, 740],
  ] as const) {
    await p.setViewportSize({ width, height })
    await checkScreen(p, '关闭相机')
    expect(
      await mirror.evaluate((el) => {
        const m = el.getBoundingClientRect(),
          stage = el.parentElement!.getBoundingClientRect()
        return (
          m.x >= stage.x - 1 &&
          m.y >= stage.y - 1 &&
          m.right <= stage.right + 1 &&
          m.bottom <= stage.bottom + 1
        )
      }),
    ).toBe(true)
  }
  await b('放大镜像').click()
  await b('隐藏镜像').click()
  await expect(mirror).toBeHidden()
  await b('显示镜像').click()
  await b('关闭相机').click()
  await expect(p.locator('html')).toHaveAttribute('data-stopped', '1')
})
