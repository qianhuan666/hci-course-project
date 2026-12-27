import { expect, test, type Page } from '@playwright/test'
import { deepSeek } from '../../src/features/ai/client'
async function mock(page: Page) {
  const bodies: string[] = []
  await page.route(deepSeek, async (route) => {
    const request = route.request()
    expect(request.headers()['authorization']).toBe('Bearer test-session-secret')
    bodies.push(request.postData()!)
    if (request.postDataJSON().stream === false)
      return route.fulfill({ json: { choices: [{ message: { content: 'OK' } }] } })
    return route.fulfill({
      contentType: 'text/event-stream',
      body: 'data: {"choices":[{"delta":{"content":"今天的"}}]}\n\ndata: {"choices":[{"delta":{"content":"复盘结果"}}]}\n\ndata: [DONE]\n\n',
    })
  })
  return bodies
}
const button = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true })
async function setup(page: Page, grant = false) {
  await button(page, '杉团设置').click()
  await page.getByLabel('启用 AI 助手').check()
  await page.getByLabel('API Key', { exact: true }).fill('test-session-secret')
  await button(page, '测试连接').click()
  if (grant) await page.getByRole('dialog').getByLabel('学习统计').check()
  await button(page, '确认配置').click()
}
const open = async (page: Page) => {
  await page.goto('/#/today')
  await page.getByRole('button', { name: '和杉团聊天（可拖动）' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await button(page, '收起悬浮杉团').click()
  await page.getByRole('button', { name: /问问杉团/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
}
test('本机查询、连通测试、无授权发送与会话清理', async ({ page }) => {
  const requests = await mock(page)
  await open(page)
  const input = page.getByLabel('和杉团说点什么')
  await input.fill('今天学习了多久？')
  await button(page, '本机查询').click()
  await expect(page.getByText('本机查询 · 未联网')).toBeVisible()
  expect(requests).toHaveLength(0)
  await setup(page)
  expect(JSON.parse(requests[0]!).messages).toEqual([{ role: 'user', content: '只回复 OK' }])
  await input.fill('给我一些建议')
  await button(page, '发送').click()
  await expect(page.getByText('今天的复盘结果')).toBeVisible()
  expect(JSON.parse(requests[1]!).messages[1].content).toBe('给我一些建议')
  expect(
    await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage)),
  ).not.toContain('test-session-secret')
  await button(page, '清空对话').click()
  await expect(page.getByText('今天的复盘结果')).toHaveCount(0)
  await button(page, '杉团设置').click()
  await page.getByLabel('模型服务商').selectOption('custom')
  await expect(page.getByLabel('API Key', { exact: true })).toHaveValue('')
  await button(page, '返回对话').click()
  await expect(page.getByText(/配置模型后可对话/)).toBeVisible()
})
test('睡前复盘只发获准摘要，复盘可单独保存，刷新后不保存密钥', async ({ page }) => {
  const requests = await mock(page)
  await page.goto('/#/rest?panel=close')
  await page.getByRole('button', { name: '生成今日复盘' }).click()
  await setup(page, true)
  await button(page, '发送').click()
  await button(page, '保存到本机').click()
  await expect(button(page, '已保存')).toBeVisible()
  expect(requests[1]).toContain('学习统计')
  expect(requests[1]).not.toMatch(/学习任务及便签|睡眠统计|运动统计|疲劳与情绪/)
  await page.reload()
  await page.getByRole('button', { name: '生成今日复盘' }).click()
  await expect(page.getByText(/配置模型后可对话/)).toBeVisible()
  await button(page, '已保存的复盘').click()
  await expect(page.getByText('今天的复盘结果')).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await button(page, '删除复盘').click()
  await expect(page.getByText(/还没有保存/)).toBeVisible()
})
test('趋势范围与指标随选择变化，原页保留', async ({ page }) => {
  await page.goto('/#/today/trends?size=3&end=2026-01-09&sleep=off&move=off')
  await page.getByRole('button', { name: '杉团解读趋势' }).click()
  const panel = page.getByRole('dialog')
  await expect(panel).toContainText('2026-01-07 至 2026-01-09')
  await expect(panel).toContainText('2026-01-04 至 2026-01-06')
  await expect(panel).not.toContainText('运动统计')
  await expect(panel).not.toContainText('睡眠统计')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(page.getByLabel('区间结束日期')).toHaveValue('2026-01-09')
})
test('错误、取消与再次发送均不阻断原页面', async ({ page }) => {
  const requests = await mock(page)
  await open(page)
  await setup(page, true)
  await page.getByText(/附带 1 项/).click()
  await button(page, '本次不附带').click()
  await page.getByLabel('和杉团说点什么').fill('建议')
  await button(page, '发送').click()
  await expect(page.getByText('今天的复盘结果')).toBeVisible()
  expect(requests[1]).not.toContain('学习统计')
  await page.route(deepSeek, (r) => r.fulfill({ status: 401, body: 'never-display-this' }))
  await button(page, '重新生成').click()
  await button(page, '发送').click()
  await expect(page.getByText(/密钥无效/)).toBeVisible()
  await expect(page.getByText('never-display-this')).toHaveCount(0)
  await page.route(deepSeek, () => {})
  await button(page, '发送').click()
  await button(page, '停止生成').click()
  await expect(page.getByText('已停止生成。')).toBeVisible()
  await button(page, '关闭杉团').click()
  await expect(page.getByRole('navigation')).toBeVisible()
})

test('学习规划可编辑，天气需主动添加，撤回授权后上下文不再发送', async ({ page }) => {
  const requests = await mock(page)
  await page.route('https://api.open-meteo.com/**', (r) =>
    r.fulfill({
      json: {
        current: {
          time: '2026-12-17T09:00',
          temperature_2m: 21,
          apparent_temperature: 20,
          weather_code: 0,
          precipitation: 0,
          wind_speed_10m: 1,
        },
      },
    }),
  )
  await page.goto('/#/study')
  await page.getByRole('button', { name: '请杉团帮我规划学习' }).click()
  await setup(page, true)
  await page.getByLabel('学习内容').fill('矩阵乘法')
  await page.getByLabel('可用分钟').fill('35')
  await button(page, '填入规划问题').click()
  const input = page.getByLabel('和杉团说点什么')
  await expect(input).toHaveValue(/35 分钟.*矩阵乘法/)
  await expect(input).not.toHaveValue(/天气/)
  await button(page, '＋校园天气').click()
  await expect(input).toHaveValue(/晴，21℃/)
  expect(requests).toHaveLength(1)
  await button(page, '发送').click()
  await expect(page.getByText('今天的复盘结果')).toBeVisible()
  await button(page, '杉团设置').click()
  await page.getByRole('dialog').getByLabel('学习统计').uncheck()
  await button(page, '确认配置').click()
  await expect(page.getByText('今天的复盘结果')).toHaveCount(0)
  await input.fill('还可以做什么？')
  await button(page, '发送').click()
  await expect(page.getByText('今天的复盘结果')).toBeVisible()
  expect(requests[2]).not.toMatch(/学习统计|矩阵乘法|天气晴/)
  await button(page, '关闭杉团').click()
  await expect(page.getByRole('button', { name: '开始学习' })).toBeVisible()
})
test('周报沿用已选日期和场景，断网时仍可查记录', async ({ page, context }) => {
  const requests = await mock(page)
  await page.goto('/#/today/weekly?week=2026-01-09&scene=library&metric=completed')
  await page.getByRole('button', { name: '杉团解读周报' }).click()
  const panel = page.getByRole('dialog')
  await expect(panel).toContainText(/图书馆/)
  await expect(panel).toContainText('2026-01-05 至 2026-01-11')
  await expect(panel).toContainText('实际完成')
  await setup(page)
  await expect(panel).toContainText('AI 已连接')
  await context.setOffline(true)
  await expect(panel).toContainText('连接异常 · 离线')
  await button(page, '发送').click()
  await expect(panel).toContainText('当前离线')
  await button(page, '查今日记录').click()
  await expect(panel).toContainText('本机查询 · 未联网')
  await context.setOffline(false)
  await expect(panel).not.toContainText('连接异常 · 离线')
  expect(requests).toHaveLength(1)
})
