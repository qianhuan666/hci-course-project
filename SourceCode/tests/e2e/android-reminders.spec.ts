import { expect, test, type Page } from '@playwright/test'

type Device = Window & {
  calls: { method: string; data?: { kind?: string; session?: string; exact?: boolean } }[]
  openTimer: (event: { session: string }) => void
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
