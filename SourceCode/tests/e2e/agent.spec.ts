import { initialState } from '../../src/domain/model'
import { test, expect, type Page } from '@playwright/test'
import { deepSeek } from '../../src/features/ai/client'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const snapshot = (p: Page) =>
  p.evaluate(
    (empty) => JSON.parse(localStorage.getItem('campus-health.snapshot') ?? empty),
    JSON.stringify(initialState()),
  )
async function say(p: Page, q: string) {
  await p.getByLabel('告诉杉团').fill(q)
  await button(p, '发送给杉团').click()
}
async function visit(p: Page, name: string) {
  await p.getByRole('navigation').getByRole('link', { name, exact: true }).click()
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-17T14:00:00+08:00'))
  await page.route('**/api.open-meteo.com/**', (r) => r.abort())
  await page.goto('/#/today')
  await expect(page.getByRole('button', { name: '切换交互模式' })).toHaveCount(0)
  await visit(page, 'AI 杉团')
  await expect(page.getByLabel('告诉杉团')).toBeVisible()
})
test('草稿跨页面保留，补记只保存一次，能撤销', async ({ page, isMobile }) => {
  if (isMobile)
    await expect(page.getByRole('navigation').getByRole('link')).toHaveText([
      'AI 杉团',
      '今天',
      '学习',
      '运动',
      '休息',
      '健康',
    ])
  await say(page, '刚打了半小时羽毛球')
  await say(page, '改成40分钟')
  await expect(page.getByLabel('运动时长（分钟）')).toHaveValue('40')
  expect((await snapshot(page)).activities).toHaveLength(0)
  await visit(page, '今天')
  await button(page, '继续核对杉团草稿').click()
  await expect(page.getByLabel('运动时长（分钟）')).toHaveValue('40')
  await button(page, '确认补记').dblclick()
  await expect(page.getByText('已补记到运动记录。')).toBeVisible()
  expect((await snapshot(page)).activities).toMatchObject([{ name: '羽毛球', actualSec: 2400 }])
  await button(page, '关闭杉团').click()
  await visit(page, 'AI 杉团')
  await button(page, '撤销补记').click()
  await button(page, '确认撤销补记').click()
  await expect(page.getByText('已撤销补记。')).toBeVisible()
  expect((await snapshot(page)).activities).toHaveLength(0)
})
test('记忆逐项确认、刷新持久化、暂停、编辑和删除', async ({ page }) => {
  await say(page, '我一般晚上学习效率高，不喜欢早起跑步，最近在准备期末考试')
  await expect(button(page, '确认记住')).toHaveCount(3)
  expect((await snapshot(page)).agent?.memories ?? []).toHaveLength(0)
  await button(page, '确认记住').first().click()
  await button(page, '忽略').first().click()
  await button(page, '忽略').click()
  await page.reload()
  await button(page, '记忆').click()
  await expect(page.getByText(/学习偏好 · 对话确认/)).toBeVisible()
  expect((await snapshot(page)).agent.memories).toHaveLength(1)
  await button(page, '编辑').click()
  await page.getByLabel('记忆内容').fill('喜欢早读')
  await button(page, '保存记忆').click()
  await button(page, '暂停').click()
  await expect(page.getByText('已暂停', { exact: true })).toBeVisible()
  await button(page, '删除记忆').click()
  await button(page, '确认删除记忆').click()
  await expect(page.getByText('记忆库 · 0')).toBeVisible()
})
test('本机多轮计时与仅建议权限，取消无写入', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByLabel('杉团操作权限').selectOption('suggest')
  await page.getByRole('navigation').getByRole('link', { name: 'AI 杉团', exact: true }).click()
  await say(page, '我想学习')
  await say(page, '25分钟')
  await say(page, '改成 30 分钟')
  await expect(page.getByLabel('时长（分钟）', { exact: true })).toHaveValue('30')
  await expect(button(page, '确认开始')).toBeDisabled()
  await button(page, '取消').click()
  await say(page, '刚刚跑了20分钟')
  await expect(button(page, '确认补记')).toBeDisabled()
  await say(page, '取消')
  expect((await snapshot(page)).activities).toHaveLength(0)
  expect((await snapshot(page)).studies).toHaveLength(0)
})
test('外部工具请求需单次授权，只发送当前输入，响应只能生成草稿', async ({ page }) => {
  const bodies: string[] = []
  await page.route(deepSeek, (route) => {
    const body = route.request().postDataJSON()
    if (!body.tools) return route.fulfill({ json: { choices: [{ message: { content: 'OK' } }] } })
    bodies.push(JSON.stringify(body))
    return route.fulfill({
      json: {
        choices: [
          {
            message: {
              tool_calls: [
                {
                  type: 'function',
                  function: {
                    name: 'start_timer',
                    arguments: JSON.stringify({ kind: 'study', title: '阅读', minutes: 15 }),
                  },
                },
              ],
            },
          },
        ],
      },
    })
  })
  await say(page, '记住我喜欢图书馆学习')
  await button(page, '确认记住').click()
  await button(page, '连接模型（可选）').click()
  await page.getByLabel('启用 AI 助手').check()
  await page.getByLabel('API Key', { exact: true }).fill('test-session-secret')
  await button(page, '测试连接').click()
  await button(page, '确认配置').click()
  await button(page, '关闭杉团').click()
  await say(page, '陪我读一刻钟书吧')
  await expect(button(page, '同意并发送')).toBeVisible()
  expect(bodies).toHaveLength(0)
  await button(page, '同意并发送').click()
  await expect(button(page, '确认开始')).toBeVisible()
  expect(bodies).toHaveLength(1)
  expect(bodies[0]).not.toContain('图书馆')
  expect(bodies[0]).toContain('start_timer')
  expect((await snapshot(page)).studies).toHaveLength(0)
})
test('320 像素夜间表单和工作区无横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 690 })
  await page.clock.setFixedTime(new Date('2026-12-17T22:00:00+08:00'))
  await page.reload()
  await say(page, '刚打了半小时羽毛球')
  for (const tab of ['对话', '今日健康计划', '记忆', '复盘']) {
    await button(page, tab).click()
    if (tab === '记忆') await button(page, '添加记忆').click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('管家补记后手动修改，健康中心与杉团同步', async ({ page, isMobile }) => {
  await say(page, '刚打了羽毛球')
  await say(page, '30分钟')
  await button(page, '确认补记').click()
  await visit(page, '今天')
  await button(page, '查看杉团补记').click()
  await page.getByRole('dialog').getByRole('link', { name: '查看或修改' }).click()
  await page.getByLabel('球类开始时间').fill('2026-12-17T13:38')
  await button(page, '保存更正').click()
  await page
    .getByRole('navigation')
    .getByRole('link', { name: isMobile ? '健康' : '健康中心', exact: true })
    .click()
  await expect(page.getByRole('link', { name: /2026-12-17 .*运动22分钟/ })).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: '今天' }).click()
  await visit(page, 'AI 杉团')
  await expect(page.getByText('羽毛球 · 22 分钟')).toBeVisible()
  await expect(button(page, '撤销补记')).toHaveCount(0)
})
test('计时暂停后切换不重建任务和提醒', async ({ page }) => {
  await say(page, '学习25分钟')
  await button(page, '确认开始').click()
  await button(page, '暂停学习').click()
  const before = await snapshot(page)
  await page.goto('/#/today')
  await visit(page, '今天')
  await visit(page, 'AI 杉团')
  const after = await snapshot(page)
  expect(after.studies).toEqual(before.studies)
  expect(after.reminders).toEqual(before.reminders)
  await page.getByRole('link', { name: /继续当前任务/ }).click()
  await expect(button(page, '继续学习')).toBeVisible()
})

test('升级后不再展示或读取旧课表，原数据保留', async ({ page }) => {
  const current = await snapshot(page)
  const date = '2026-12-17'
  const timetable = {
    term: '2026-12-14',
    travel: 10,
    courses: [
      {
        id: 'course',
        title: '数据结构',
        room: '一教',
        date,
        start: '14:35',
        end: '15:20',
        repeat: 'once',
        until: date,
        skip: [],
      },
    ],
  }
  await page.evaluate((s) => localStorage.setItem('campus-health.snapshot', JSON.stringify(s)), {
    ...current,
    preferences: { ...current.preferences, courseNotifications: true },
    timetable,
  })
  await page.reload()
  await expect(page.getByText(/日程与课表|下一节/)).toHaveCount(0)
  await say(page, '学习30分钟')
  await expect(button(page, '确认开始')).toBeVisible()
  await expect(page.getByText(/数据结构/)).toHaveCount(0)
  await say(page, '改成 20 分钟')
  await expect(page.getByText(/与「数据结构」上课或出发时间冲突/)).toHaveCount(0)
  await button(page, '取消').click()
  expect((await snapshot(page)).studies).toHaveLength(0)
  await page.goto('/#/today/schedule')
  await expect(page).toHaveURL(/#\/today$/)
  await expect(page.locator('a[href*="schedule"]')).toHaveCount(0)
  await button(page, '状态不错').click()
  await expect
    .poll(async () => (await snapshot(page)).preferences.courseNotifications)
    .toBeUndefined()
  expect((await snapshot(page)).timetable).toEqual(timetable)
})
test('已有用户升级后仍保留手动布局和原记录', async ({ page, isMobile }) => {
  await say(page, '刚跑了10分钟')
  await button(page, '确认补记').click()
  const saved = await snapshot(page)
  saved.agent = { mode: 'agent', permission: 'suggest' }
  await page.evaluate(
    (s) => localStorage.setItem('campus-health.snapshot', JSON.stringify(s)),
    saved,
  )
  await page.goto('/#/today')
  await page.reload()
  await expect(page.getByRole('heading', { name: '今天', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: '首次选择' })).toHaveCount(0)
  if (isMobile)
    await expect(page.getByRole('navigation').getByRole('link')).toHaveText([
      'AI 杉团',
      '今天',
      '学习',
      '运动',
      '休息',
      '健康',
    ])
  expect((await snapshot(page)).activities).toEqual(saved.activities)
  await page.goto('/#/settings')
  await expect(page.getByLabel('空档关怀建议')).toBeChecked()
  await expect(page.getByLabel('杉团操作权限')).toHaveValue('suggest')
})
