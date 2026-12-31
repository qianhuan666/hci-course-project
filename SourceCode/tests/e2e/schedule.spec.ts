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
async function add(page: Page) {
  await page.goto('/#/today')
  await page.getByRole('link', { name: /全天日程/ }).click()
  await button(page, '添加课程').click()
  await page.getByLabel('课程名称').fill('工程数学')
  await page.getByLabel('上课时间').fill('10:00')
  await page.getByLabel('下课时间').fill('11:00')
  await page.getByLabel('重复方式').selectOption('odd')
  await button(page, '保存课程').click()
  await expect(page.getByText('可用 50 分钟')).toBeVisible()
}
test('课程单双周、出发时间、单次调课、停课和恢复', async ({ page }) => {
  await add(page)
  await page.getByLabel('个人可用时间').fill('6')
  await expect(page.getByText('可用 6 分钟')).toBeVisible()
  await fits(page)
  const date = page.getByLabel('日程日期')
  await date.fill('2026-12-24')
  await expect(page.getByText('这一天暂无安排或记录。')).toBeVisible()
  await date.fill('2026-12-31')
  await button(page, '本次停课').click()
  await page.getByText(/全部课程 ·/).click()
  await button(page, '恢复 2026-12-31 原课次').click()
  await button(page, '单次调课').click()
  await page.getByLabel('上课日期').fill('2027-01-01')
  await button(page, '保存课程').click()
  await expect(date).toHaveValue('2027-01-01')
  await expect(button(page, '编辑课程')).toBeVisible()
  await page.reload()
  await date.fill('2026-12-31')
  await expect(page.getByText('这一天暂无安排或记录。')).toBeVisible()
  expect((await state(page)).timetable.courses).toHaveLength(2)
})
test('计划顺延前显示预览，自动避课，取消保留原计划', async ({ page }) => {
  await add(page)
  await button(page, '制定今日健康计划').click()
  await page.getByLabel('今天的目标').fill('复习微积分')
  await page.getByLabel('可用时间（分钟）', { exact: true }).fill('30')
  await button(page, '生成本机计划').click()
  await button(page, '确认保存计划').click()
  await button(page, '关闭杉团').click()
  await page.getByLabel('计划开始时间').fill('09:10')
  await button(page, '预览调整').click()
  await button(page, '确认排期').click()
  await page.getByLabel('延后分钟数').fill('30')
  await button(page, '预览调整').click()
  await expect(page.getByText('09:10 → 11:00')).toBeVisible()
  await fits(page)
  await button(page, '取消调整').click()
  expect((await state(page)).healthPlan.times[0]).toBe('09:10')
  await button(page, '预览调整').click()
  await button(page, '确认排期').click()
  await page.reload()
  await expect(button(page, '学习延期')).toBeVisible()
  expect((await state(page)).healthPlan.times[0]).toBe('11:00')
})
test('中文截图本地识别后可校对，确认前没有保存', async ({ page }) => {
  await page.goto('/#/today/schedule')
  await button(page, '截图导入').click()
  const data = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1060
    c.height = 230
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.font = '40px Microsoft YaHei, sans-serif'
    ctx.fillStyle = '#132e21'
    ctx.fillText('周一 08:00-09:40 高等数学', 50, 84)
    ctx.fillText('周三 14:00-15:40 数据结构', 50, 174)
    return c.toDataURL()
  })
  await page.getByLabel('选择课表截图').setInputFiles({
    name: 'courses.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data.split(',')[1]!, 'base64'),
  })
  await expect(page.getByText(/生成了 2 条草稿/)).toBeVisible({ timeout: 20000 })
  await fits(page)
  expect((await state(page)).timetable).toBeUndefined()
  await page.getByLabel('课程名称').first().fill('高数 A')
  await button(page, '确认导入').click()
  await expect(page.getByText('高数 A', { exact: true }).first()).toBeVisible()
  expect((await state(page)).timetable.courses[1].start).toBe('14:00')
})
test('杉团分身拒绝授权后支持手动体验，补记球类进入时间轴', async ({ page }) => {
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
  await page.goto('/#/today/schedule')
  await expect(page.getByText('羽毛球', { exact: true })).toBeVisible()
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
