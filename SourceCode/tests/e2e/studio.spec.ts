import { test, expect } from '@playwright/test'
import { fakeCamera } from '../fixtures/camera'
test('体感练习室手势需主动开启，完成一次动作，暂停释放相机，核对后计入成长', async ({
  page: p,
}) => {
  await fakeCamera(p)
  await p.route('**/adapters/vision.ts*', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `
 export async function openVision(){return {close(){},detect(){
 const move=document.body.dataset.move
 const p=Array.from({length:33},(_,i)=>({x:i%2?.62:.38,y:i===11||i===12?.4:.65,visibility:1}))
 if(move==='up')p[15].y=p[16].y=.2
 if(move==='cross'){p[15].x=.34;p[16].x=.66;p[15].y=p[16].y=.44}
 return p
 }}}
 `,
    }),
  )
  const move = (value: string) =>
    p.evaluate((v) => {
      document.body.dataset.move = v
    }, value)
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/#/move/studio')
  await move('up')
  await b('开启相机').click()
  await expect(p.getByText('相机已开启')).toBeVisible()
  await expect(p.getByLabel('启用手势控制')).not.toBeChecked()
  await p.getByLabel('启用手势控制').check()
  await expect(p.getByText(/保持手势确认「开始训练」/)).toBeVisible()
  await move('')
  await expect(p.getByText(/保持手势确认/)).toHaveCount(0)
  await expect(b('开始训练')).toBeVisible()
  await move('up')
  await expect(p.getByRole('timer')).toBeVisible({ timeout: 10000 })
  await move('')
  await expect(p.getByText('0 次', { exact: true })).toBeVisible({ timeout: 10000 })
  await expect(p.getByText(/双手从身体两侧/)).toBeVisible()
  await b('放大镜像').click()
  await b('缩小镜像').click()
  await b('隐藏镜像').click()
  await expect(p.getByText('相机已开启')).toBeVisible()
  await b('显示镜像').click()
  await move('up')
  await expect(p.getByText(/已触达/)).toBeVisible()
  await move('')
  await expect(p.getByText('1 次', { exact: true })).toBeVisible()
  await move('cross')
  await expect(b('继续')).toBeVisible({ timeout: 10000 })
  await expect(p.locator('html')).toHaveAttribute('data-stopped', '1')
  await b('继续').click()
  await expect(b('开启相机')).toBeVisible()
  await b('结束训练').click()
  await expect(p.getByLabel('本人核对次数')).toHaveValue('1')
  await p.getByLabel('本人核对次数').fill('0')
  await b('保存记录').click()
  await expect(p).toHaveURL(/#\/move$/)
  await p.goto('/#/today/report')
  const report = p.getByRole('region', { name: '杉团成长记' })
  await expect(report).toContainText('本期陪练 1 天')
  await report.getByText('查看活动与陪练明细').click()
  await expect(report.getByText(/坐姿抬臂 · 确认 0 次/)).toBeVisible()
  await report.getByRole('link', { name: '核对记录' }).click()
  await b('删除记录').click()
  await p.getByText('确认删除记录').click()
  await expect(report).toContainText('本期暂无陪练记录')
})
test('不同屏幕下切换场景、节拍和仅计时，无相机请求', async ({ page: p }) => {
  await fakeCamera(p)
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/#/move')
  await p.getByRole('button', { name: /校园轻运动/ }).click()
  await expect(p.getByRole('link', { name: /体感练习室/ })).toHaveCount(0)
  await b('宿舍').click()
  await p.getByRole('link', { name: /站姿提踵/ }).click()
  await expect(p.getByRole('heading', { name: '站姿提踵' })).toBeVisible()
  await expect(b('开启相机')).toHaveCount(0)
  await expect(b('图书馆')).toHaveCount(0)
  await expect(p.getByLabel('选择场景')).toHaveCount(0)
  await b('换个动作').click()
  const picker = p.getByRole('dialog', { name: '换个动作' })
  await expect(picker.getByRole('button', { pressed: true })).toHaveText('站姿提踵')
  await b('校园节奏操').click()
  await expect(picker).not.toBeVisible()
  await expect(p).toHaveURL(/routine=beat/)
  await b('训练设置').click()
  await b('慢速').click()
  await b('完成').click()
  await expect(b('开始训练')).toBeInViewport()
  expect(
    await b('开始训练').evaluate((el) => {
      const box = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    }),
  ).toBe(true)
  await b('开始训练').click()
  await expect(p.getByText('仅计时', { exact: true })).toBeVisible()
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [568, 320],
  ] as const) {
    await p.setViewportSize({ width, height })
    await expect(b('结束训练')).toBeInViewport()
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await expect(p.locator('html')).not.toHaveAttribute('data-calls')
  await b('结束训练').click()
  await b('保存记录').click()
  await expect(p).toHaveURL(/#\/move$/)
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('campus-health.snapshot')!))
  expect(saved.activities).toHaveLength(1)
  expect(saved.activities[0]).toMatchObject({ campus: 'beat', count: null })
})

test('手势呼出杉团时停止相机，关闭聊天后需要重新开启', async ({ page: p }) => {
  await fakeCamera(p)
  await p.route('**/adapters/vision.ts*', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `
 export async function openVision(){return {close(){},detect(){
 return Array.from({length:33},(_,i)=>({x:i===11?.62:i===12?.38:.5,y:i===15||i===16?.15:.45,visibility:1}))
 }}}
 `,
    }),
  )
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/#/move/studio')
  await b('开启相机').click()
  await p.getByLabel('启用手势控制').check()
  await expect(p.getByText(/保持手势确认「打开杉团」/)).toBeVisible()
  await expect(p.locator('html')).toHaveAttribute('data-stopped', '1')
  await b('关闭杉团').click()
  await expect(b('开启相机')).toBeVisible()
  await expect(p.locator('html')).toHaveAttribute('data-calls', '1')
})
test('拒绝相机后仍能计时，重试由本人决定', async ({ page: p }) => {
  await fakeCamera(p, 'denied')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/#/move/studio')
  await b('开启相机').click()
  await expect(p.getByText('相机未获授权，可以继续计时。')).toBeVisible()
  await b('开始训练').click()
  await expect(p.getByRole('timer')).toBeVisible()
  await expect(p.locator('html')).toHaveAttribute('data-calls', '1')
  await expect(p.getByLabel('启用手势控制')).toHaveCount(0)
})

test('相机入镜自动开始，弹窗期间不启动，收起后只倒计时一次', async ({ page: p }) => {
  await fakeCamera(p)
  await p.route('**/adapters/vision.ts*', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `export async function openVision(){return {close(){},detect(){return Array.from({length:33},(_,i)=>({x:i%2?.62:.38,y:i===11||i===12?.4:.65,visibility:1}))}}}`,
    }),
  )
  await p.goto('/#/move/studio?routine=lift')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await b('开启相机').click()
  await expect(p.getByRole('status')).toContainText('秒后开始')
  await b('换个动作').click()
  await p.waitForTimeout(3200)
  await expect(p.getByRole('dialog')).toBeVisible()
  await b('双臂伸展').click()
  await expect(p.getByRole('status')).toContainText('秒后开始')
  await expect(p.getByRole('timer')).toBeVisible({ timeout: 8500 })
  await expect(p.getByRole('status')).not.toContainText('秒后开始')
  await expect(p.getByText('0 次', { exact: true })).toBeVisible({ timeout: 1500 })
  await expect(p.locator('html')).toHaveAttribute('data-calls', '1')
  await b('结束训练').click()
  await expect(p.locator('html')).toHaveAttribute('data-stopped', '1')
})
