import { expect, test, type Page } from '@playwright/test'

type Device = Window & {
  calls: {
    method: string
    data?: {
      kind?: string
      session?: string
      exact?: boolean
      items?: { kind: string; session: string; due: number }[]
    }
  }[]
  openTimer: (event: { session: string; kind?: string }) => void
}

async function mockAndroid(page: Page, grant: boolean) {
  await page.clock.install({ time: new Date('2026-12-17T12:10:00+08:00') })
  await page.addInitScript((grant) => {
    const device = window as unknown as Device
    device.calls = []
    let granted = false
    Object.assign(window, {
      androidBridge: {},
      Capacitor: {
        PluginHeaders: [
          {
            name: 'SystemBars',
            methods: ['hide', 'show'].map((name) => ({ name, rtype: 'promise' })),
          },
          {
            name: 'CampusReminders',
            methods: ['requestNotices', 'sync', 'settings', 'addListener', 'removeListener'].map(
              (name) => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' }),
            ),
          },
        ],
        nativeCallback(
          _: string,
          method: string,
          options: { eventName: string },
          callback: Device['openTimer'],
        ) {
          if (method === 'addListener' && options.eventName === 'openTimer')
            device.openTimer = callback
          return '1'
        },
        async nativePromise(_: string, method: string, data: Device['calls'][number]['data']) {
          device.calls.push({ method, data })
          if (method === 'requestNotices') granted = grant
          return { granted, exact: false, study: true, nap: true, silent: true }
        },
      },
    })
  }, grant)
}
const calls = (page: Page) => page.evaluate(() => (window as unknown as Device).calls)
const latest = async (page: Page) =>
  (await calls(page)).filter((c) => c.method === 'sync').at(-1)?.data

test('安卓专注全屏控制系统栏，返回、退出专注都恢复系统栏并保留计时', async ({ page }) => {
  await mockAndroid(page, true)
  await page.addInitScript(() =>
    Object.defineProperty(document, 'fullscreenEnabled', { value: false }),
  )
  await page.setViewportSize({ width: 844, height: 390 })
  await page.goto('/#/study')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const bars = async () =>
    (await calls(page)).map((c) => c.method).filter((m) => m === 'hide' || m === 'show')
  await button('开始学习').click()
  await button('全屏').click()
  await expect.poll(bars).toEqual(['hide'])
  await page.clock.fastForward(61000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(async () => (await bars()).length).toBeGreaterThan(1)
  await expect(button('退出全屏')).toBeVisible()
  expect(
    await page.evaluate(() =>
      document.dispatchEvent(new Event('exitAppFullscreen', { cancelable: true })),
    ),
  ).toBe(false)
  await expect.poll(async () => (await bars()).at(-1)).toBe('show')
  await button('全屏').click()
  await button('退出全屏').click()
  await expect.poll(async () => (await bars()).slice(-2)).toEqual(['hide', 'show'])
  await button('全屏').click()
  await expect.poll(async () => (await bars()).at(-1)).toBe('hide')
  await button('退出专注').click()
  await expect.poll(async () => (await bars()).at(-1)).toBe('show')
  await button('进入专注').click()
  await expect(page.getByRole('timer')).toHaveText(/^00:01:/)
  await expect(button('全屏')).toBeVisible()
})

test('安卓短屏午休提醒不把开始按钮挤到底栏下面', async ({ page }) => {
  await mockAndroid(page, true)
  await page.goto('/#/rest')
  await expect(page.getByLabel('锁屏午休闹钟')).toBeVisible()
  const start = page.getByRole('button', { name: '开始午休' })
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height })
    await expect
      .poll(() =>
        start.evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return el.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 2))
        }),
      )
      .toBe(true)
  }
})

test('安卓拒绝通知后不开启闹钟，并可进入系统通知设置', async ({ page }) => {
  await mockAndroid(page, false)
  await page.goto('/#/rest')
  const alarm = page.getByLabel('锁屏午休闹钟')
  await expect(alarm).not.toBeChecked()
  expect((await calls(page)).some((c) => c.method === 'requestNotices')).toBe(false)
  await alarm.click()
  await page.getByRole('button', { name: '系统通知设置' }).click()
  await expect(alarm).not.toBeChecked()
  expect(await calls(page)).toContainEqual({ method: 'settings', data: { exact: false } })
  await page.getByText('开始午休').click()
  await expect(page.getByRole('timer')).toBeVisible()
  expect((await latest(page))?.kind).toBeUndefined()
})

test('安卓开启午休闹钟后提示精确权限，暂停撤销，继续重设', async ({ page }) => {
  await mockAndroid(page, true)
  await page.goto('/#/rest')
  await page.getByLabel('锁屏午休闹钟').check()
  await page.getByRole('button', { name: '允许准时提醒' }).click()
  expect(await calls(page)).toContainEqual({ method: 'settings', data: { exact: true } })
  await page.getByText('开始午休').click()
  await expect.poll(async () => (await latest(page))?.kind).toBe('nap')
  await page.clock.fastForward(10000)
  await page.getByRole('button', { name: '暂停', exact: true }).click()
  await expect.poll(async () => (await latest(page))?.kind).toBeUndefined()
  await page.getByText('继续', { exact: true }).click()
  await expect.poll(async () => (await latest(page))?.kind).toBe('nap')
})

test('安卓学习通知只打开当前任务，暂停撤销通知', async ({ page }) => {
  await mockAndroid(page, true)
  await page.goto('/#/study')
  await page.getByLabel('学习与短休后台提醒').check()
  await page.getByText('开始学习', { exact: true }).click()
  await expect.poll(async () => (await latest(page))?.kind).toBe('study')
  const session = (await latest(page))!.session!
  await page.getByRole('button', { name: '退出专注' }).click()
  await page.getByRole('navigation').getByText('休息').click()
  const tap = (session: string) =>
    page.evaluate((session) => (window as unknown as Device).openTimer({ session }), session)
  await tap('expired')
  await expect(page).toHaveURL(/#\/rest$/)
  await tap(session)
  await expect(page).toHaveURL(/#\/study\//)
  await page.getByText('暂停学习', { exact: true }).click()
  await expect.poll(async () => (await latest(page))?.kind).toBeUndefined()
})

test('健康计划在采纳后才安排，点击进入健康计划，取消后清空并忽略旧通知', async ({ page }) => {
  await mockAndroid(page, true)
  await page.goto('/#/agent/day')
  await page.getByLabel('开启本次健康计划提醒').check()
  await expect(page.getByLabel('今日健康计划通知')).not.toBeChecked()
  expect((await calls(page)).some((c) => c.method === 'requestNotices')).toBe(false)
  await page.getByLabel('今日健康计划通知').check()
  await page.getByLabel('今日目标').fill('私密内容')
  await page.getByRole('button', { name: '生成今日安排', exact: true }).click()
  expect((await latest(page))?.items).toEqual([])
  await page.getByRole('button', { name: '采纳计划', exact: true }).click()
  const planned = async () =>
    (await latest(page))?.items?.filter((item) => item.kind === 'plan') ?? []
  await expect.poll(async () => (await planned()).length).toBeGreaterThan(0)
  expect(JSON.stringify(await latest(page))).not.toContain('私密内容')
  const first = (await planned())[0]!
  await page.clock.fastForward(first.due - (await page.evaluate(() => Date.now())) + 1000)
  const tap = () => page.evaluate((event) => (window as unknown as Device).openTimer(event), first)
  await tap()
  await expect(page).toHaveURL(/#\/agent$/)
  await page.getByLabel('提醒我今天的计划').uncheck()
  await expect.poll(planned).toEqual([])
  await page.goto('/#/rest')
  await tap()
  await expect(page).toHaveURL(/#\/rest$/)
})
test('安卓睡前通知独立于午休，修改时间重排，关闭后清空', async ({ page }) => {
  await mockAndroid(page, true)
  await page.goto('/#/rest')
  await page.getByText(/睡前收尾提醒 ·/).click()
  await page.getByLabel('每日收尾时间').fill('22:00')
  await page.getByLabel('睡前收尾通知').check()
  const bed = async () => (await latest(page))?.items?.filter((v) => v.kind === 'bed') ?? []
  await expect.poll(async () => (await bed()).length).toBe(7)
  await page.getByLabel('每日收尾时间').fill('21:55')
  await expect.poll(async () => (await bed())[0]?.due).toBe(Date.parse('2026-12-17T21:55:00+08:00'))
  await page.getByLabel('锁屏午休闹钟').check()
  await page.getByText('开始午休').click()
  await expect.poll(async () => (await latest(page))?.kind).toBe('nap')
  expect(await bed()).toHaveLength(7)
  await page.goto('/#/settings')
  await page.getByLabel('睡前收尾通知').uncheck()
  await expect.poll(bed).toEqual([])
  expect((await latest(page))?.kind).toBe('nap')
})
test('网页通知仅在许可后切到后台时发出，点击可返回收尾', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-17T21:58:00+08:00') })
  type BrowserMock = Window & { notices: string[]; tapNotice: () => void }
  await page.addInitScript(() => {
    const w = window as unknown as BrowserMock
    w.notices = []
    class MockNotification {
      static permission = 'default'
      static async requestPermission() {
        MockNotification.permission = 'granted'
        return 'granted'
      }
      onclick?: () => void
      constructor(title: string) {
        w.notices.push(title)
        w.tapNotice = () => this.onclick?.()
      }
      close() {}
    }
    Object.defineProperty(window, 'Notification', { value: MockNotification, configurable: true })
  })
  await page.goto('/#/settings')
  await page.getByLabel('睡前收尾通知').check()
  await expect(page.getByLabel('睡前收尾通知')).toBeChecked()
  await page.goto('/#/rest')
  await page.getByText(/睡前收尾提醒 ·/).click()
  await page.getByLabel('每日收尾时间').fill('21:59')
  await page.clock.fastForward(60000)
  const notices = () => page.evaluate(() => (window as unknown as BrowserMock).notices)
  expect(await notices()).toEqual([])
  await page.getByLabel('每日收尾时间').fill('22:00')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.clock.fastForward(60000)
  await expect.poll(notices).toEqual(['睡前收尾提醒'])
  await page.evaluate(() => (window as unknown as BrowserMock).tapNotice())
  await expect(page).toHaveURL(/#\/wind-down$/)
})
