import { fakeCamera } from '../fixtures/camera'
import { test, expect, type Page } from '@playwright/test'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const state = (p: Page) =>
  p.evaluate(() => JSON.parse(localStorage.getItem('campus-health.snapshot') ?? '{}'))
const fits = async (p: Page) =>
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-17T09:00:00+08:00'))
  await page.route('**/api.open-meteo.com/**', (r) => r.abort())
})
test('杉团分身拒绝授权后支持手动体验，补记球类保存运动记录', async ({ page }) => {
  await fakeCamera(page, 'denied')
  await page.goto('/#/move')
  await page.getByRole('button', { name: /杉团陪练/ }).click()
  await page.getByText('杉团分身').click()
  await button(page, '开启相机跟随').click()
  await expect(page.getByText(/可使用手动体验/)).toBeVisible()
  await page.getByRole('slider').fill('-80')
  await fits(page)
  await page.getByText('返回运动').click()
  await page.getByText('刚刚走过').click()
  await page.getByLabel('补记项目').selectOption('ball')
  await page.getByLabel('项目名称').fill('羽毛球')
  await page.getByLabel('开始时间').fill('2026-12-17T08:00')
  await page.getByLabel('结束时间').fill('2026-12-17T08:35')
  await fits(page)
  await button(page, '保存运动').click()
  expect((await state(page)).activities[0]).toMatchObject({ kind: 'ball', actualSec: 2100 })
  expect((await state(page)).activities[0].name).toBe('羽毛球')
})

test('分身随模拟视频动作改变，打开聊天或离开时释放视频轨道', async ({ page }) => {
  await fakeCamera(page)
  await page.route('**/adapters/vision.ts*', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `
 export async function openVision(){
 return {
 detect(){
 const points=Array.from({length:17},()=>({x:0.5,y:0.4,visibility:1}))
 for(let i=0;i<3;i++){
 points[i*2+11].x=0.6+0.12*i
 points[i*2+12].x=0.4-0.12*i
 if(document.body.dataset.raise) points[i*2+11].y-=i*0.1
 }
 return points
 },
 close(){}
 }
 }
 `,
    }),
  )
  await page.goto('/#/move/mirror')
  const root = page.locator('html')
  await button(page, '开启相机跟随').click()
  await expect(page.getByText('正在跟随 · 镜像显示')).toBeVisible({ timeout: 10000 })
  const wrist = page.locator('svg[aria-label="杉团的手臂"] circle').first()
  await expect(wrist).toHaveAttribute('cy', '137')
  await page.evaluate(() => (document.body.dataset.raise = 'yes'))
  await expect.poll(async () => Number(await wrist.getAttribute('cy'))).toBeLessThan(120)
  await expect(root).toHaveAttribute('data-audio', 'false')
  await page.getByRole('button', { name: /问问杉团/ }).click()
  await expect(root).toHaveAttribute('data-stopped', '1')
  await button(page, '关闭杉团').click()
  await button(page, '开启相机跟随').click()
  await expect(page.getByText('正在跟随 · 镜像显示')).toBeVisible({ timeout: 10000 })
  await page.getByText('返回运动').click()
  await expect(root).toHaveAttribute('data-stopped', '2')
  expect((await state(page)).activities ?? []).toHaveLength(0)
})
