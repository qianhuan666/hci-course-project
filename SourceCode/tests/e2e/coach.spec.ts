import { test, expect } from '@playwright/test'
import { deepSeek } from '../../src/features/ai/client'
import { fakeCamera } from '../fixtures/camera'
test('杉团示范无需摄像头，陪练同步动作，离开释放镜头', async ({ page: p }) => {
  await fakeCamera(p)
  await p.route('**/adapters/vision.ts*', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `
 export async function openVision(){return {close(){},detect(){
 return Array.from({length:17},(_,i)=>({x:i%2?.65:.35,y:i>=11?.3+Math.floor((i-11)/2)*.12:.1,visibility:1}))
 }}}
 `,
    }),
  )
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/#/move/mirror')
  await b('示范').click()
  await b('下一个动作').click()
  await expect(p.getByRole('status')).toContainText('双臂展开')
  await expect(p.locator('html')).not.toHaveAttribute('data-calls')
  await b('陪练').click()
  await b('开启相机陪练').click()
  await expect(p.getByRole('status')).toContainText('即将开始')
  await expect(p.getByText('已跟上 0 个动作')).toBeVisible()
  await expect(p.getByText('已跟上 1 个动作')).toBeVisible({ timeout: 10000 })
  await b('镜像').click()
  await expect(p.locator('html')).toHaveAttribute('data-stopped', '1')
})
test('相机核对次数和感受，模型仅在确认后接收可见摘要', async ({ page: p }) => {
  await fakeCamera(p)
  const sent: string[] = []
  await p.route(deepSeek, async (r) => {
    sent.push(r.request().postDataJSON().messages.at(-1).content)
    await r.fulfill({ json: { choices: [{ message: { content: '可以休息一下。' } }] } })
  })
  await p.route('**/adapters/vision.ts*', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `
 export async function openVision(){return {close(){},detect(){
 const points=Array.from({length:33},()=>({x:.5,y:.5,visibility:1}))
 for(const [i,x,y] of [[11,.4,.35],[12,.6,.35],[15,.27,.6],[16,.73,.6],[27,.46,.8],[28,.54,.8]]) points[i]={x,y,visibility:1}
 return points
 }}}
 `,
    }),
  )
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/#/today')
  await b('和杉团聊天（可拖动）').click()
  await b('杉团设置').click()
  await p.getByLabel('启用 AI 助手').check()
  await p.getByLabel('API Key', { exact: true }).fill('mock-coach-key')
  await b('测试连接').click()
  await b('确认配置').click()
  await b('关闭杉团').click()
  await p.goto('/#/move?exercise=jumping-jack')
  await b('开始运动').click()
  await b('开启视频计数').click()
  await expect(p.getByText('准备开合跳')).toBeVisible({ timeout: 10000 })
  await b('结束运动').click()
  await p.getByLabel('本人核对次数').fill('2')
  await b('舒服些了').click()
  await p.getByText('让杉团帮我复盘').click()
  expect(sent).toHaveLength(1)
  const preview = await p.getByText(/^开合跳，用时/).innerText()
  await b('同意并发送本次摘要').click()
  await expect(p.getByText('可以休息一下。')).toBeVisible()
  expect(sent.slice(1)).toEqual([preview])
  expect(preview).toContain('本人核对 2 次')
  await b('保存记录').click()
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('campus-health.snapshot')!))
  expect(saved.activities[0]).toMatchObject({ count: 2, countCorrected: true })
  expect(saved.checkIns[0].answer).toBe('舒服些了')
})
