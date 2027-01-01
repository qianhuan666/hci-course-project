import { test, expect } from '@playwright/test'
test('杉境四个入口可见，唤醒支持跳过、暂停和保存一次', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/rest/grove')
  for (const name of ['杉境舒展', '雪境呼吸', '校园唤醒', '体感漫步'])
    await expect(p.getByRole('link', { name: new RegExp(name) })).toBeVisible()
  await p.getByRole('link', { name: /校园唤醒/ }).click()
  const button = (name: string) => p.getByRole('button', { name, exact: true })
  await button('开始引导').click()
  await p.waitForTimeout(1250)
  await button('暂停').click()
  await button('继续').click()
  await button('跳过').click()
  await button('结束').click()
  await button('保存记录').click()
  await expect(p.getByRole('heading', { name: '已保存' })).toBeVisible()
  expect(
    await p.evaluate(
      () =>
        JSON.parse(localStorage.getItem('campus-health.snapshot')!).activities.filter(
          (a: { campusSession: unknown }) => a.campusSession,
        ).length,
    ),
  ).toBe(1)
})
test('紫霞湖自动游览不记录运动，雪景可退回轻量', async ({ page: p }) => {
  await p.goto('/#/move/walk-scene')
  await p.getByRole('button', { name: /自动游览/ }).click()
  await expect(p.getByText(/已切换轻量景|紫霞湖 · 雪落南理|紫霞湖 · 静景/)).toBeVisible({
    timeout: 20000,
  })
  await p.getByRole('button', { name: '结束', exact: true }).click()
  await expect(p.getByText('自动游览不计入运动记录。')).toBeVisible()
  await expect(p.getByRole('button', { name: '保存记录' })).toHaveCount(0)
})

import { fakeCamera } from '../fixtures/camera'
test('呼吸节奏、静音预览及自然模式不申请摄像头', async ({ page: p }) => {
  await fakeCamera(p)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/rest/breathe?scene=snow')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await b('3 分钟').click()
  await expect(p.getByText(/25 轮引导/)).toBeVisible()
  await b('试播一轮').click()
  await b('自然呼吸').click()
  await b('开始引导').click()
  await p.waitForTimeout(1300)
  await b('结束').click()
  await b('保存记录').click()
  await expect(p.getByRole('heading', { name: '已保存' })).toBeVisible()
  await expect(p.locator('html')).not.toHaveAttribute('data-calls')
})
test('相机被拒可恢复仅计时，手机横屏没有横向溢出', async ({ page: p }) => {
  await fakeCamera(p, 'denied')
  await p.setViewportSize({ width: 844, height: 390 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/move/walk-scene')
  await p.getByRole('button', { name: '开启相机踏步' }).click()
  await expect(p.getByText(/相机不可用/)).toBeVisible()
  await p.getByRole('button', { name: /关闭相机.*仅计时/ }).click()
  await p.getByRole('button', { name: '继续', exact: true }).click()
  await expect(p.getByText(/画面跟随时间前进/)).toBeVisible()
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(844)
})
test('舒展可切换组合课与小空间跟练', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/study/stretch?course=desk')
  await p.getByLabel('选择课程').selectOption('back')
  await p.getByText(/查看动作/).click()
  await expect(p.getByRole('button', { name: 'Y-T-W 舒展' })).toBeVisible()
  await p.getByRole('button', { name: '小空间' }).click()
  await expect(p.getByRole('button', { name: 'Y-T-W 舒展' })).toHaveCount(0)
})

test('组合跟练刷新只恢复到暂停，保存后报告可回查', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/study/stretch?course=quick')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await b('开始引导').click()
  await p.waitForTimeout(1450)
  await p.reload()
  await b('恢复进度').click()
  await expect(b('继续')).toBeVisible()
  await b('结束').click()
  await b('保存记录').click()
  await p.getByRole('link', { name: '查看健康成长报告' }).click()
  const summary = p.getByRole('region', { name: '校园练习' })
  await expect(summary).toContainText('杉境舒展 · 1 次')
  await summary.getByText(/查看校园练习明细/).click()
  await summary.getByRole('link', { name: /杉境舒展/ }).click()
  await expect(p.getByText('原始练习分段')).toBeVisible()
})
test('五条虚拟路线可选，游览不会请求相机，停止后不落盘', async ({ page: p }) => {
  await fakeCamera(p)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/move/walk-scene')
  const picker = p.getByLabel('漫步路线')
  await expect(picker.locator('option')).toHaveCount(5)
  await picker.selectOption('books')
  await p.getByRole('button', { name: /自动游览/ }).click()
  await expect(p.getByRole('heading', { name: '去图书馆' })).toBeVisible()
  await expect(p.locator('html')).not.toHaveAttribute('data-calls')
  await p.getByRole('button', { name: '结束', exact: true }).click()
  await expect(p.getByRole('button', { name: '保存记录' })).toHaveCount(0)
})

test('相机倒数、左右落脚推进，暂停释放相机，结束只保留实际步数', async ({ page: p }) => {
  await fakeCamera(p)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.route('**/adapters/vision.ts*', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `
 export async function openVision(){return {close(){},detect(){
 const points=Array.from({length:33},(_,i)=>({x:i%2?.65:.35,y:.7,visibility:1}))
 const side=Number(document.body.dataset.leg)
 if(side){points[side].y=.43;points[side-2].y=.45}
 return points}}}`,
    }),
  )
  await p.goto('/#/move/walk-scene')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await b('开启相机踏步').click()
  await expect(p.getByText('抬起左脚踏步')).toBeVisible({ timeout: 12000 })
  await p.waitForTimeout(500)
  for (const [i, leg] of [27, 28].entries()) {
    await p.evaluate((value) => (document.body.dataset.leg = String(value)), leg)
    await p.waitForTimeout(950)
    await p.evaluate(() => delete document.body.dataset.leg)
    await expect(p.getByText(new RegExp(i + 1 + ' 步 · 虚拟进度'))).toBeVisible()
  }
  await b('暂停').click()
  await expect(p.locator('html')).toHaveAttribute('data-stopped', '1')
  await b('结束').click()
  await b('保存记录').click()
  await expect(p.getByText('已保存', { exact: true })).toBeVisible()
  expect(
    await p.evaluate(
      () => JSON.parse(localStorage.getItem('campus-health.snapshot')!).activities[0],
    ),
  ).toMatchObject({ count: 2, countSource: 'pose', kind: 'other' })
})

test('手机计步切到相机时解除旧监听，不重放步数', async ({ page: p }) => {
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true })
    Object.defineProperty(window, 'DeviceMotionEvent', {
      value: class Motion extends Event {
        static requestPermission() {
          return Promise.resolve('granted')
        }
      },
      configurable: true,
    })
  })
  await fakeCamera(p, 'denied')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('/#/move/walk-scene')
  await p.getByRole('button', { name: '手机传感器计步' }).click()
  const emit = () =>
    p.evaluate(async () => {
      for (const [timeStamp, beta] of [
        [0, 35],
        [100, 0],
        [450, 35],
      ]) {
        const e = new Event('devicemotion')
        Object.defineProperties(e, {
          rotationRate: { value: { alpha: 0, beta, gamma: 0 } },
          acceleration: { value: { x: 0, y: 0, z: 0 } },
          timeStamp: { value: timeStamp },
        })
        window.dispatchEvent(e)
        await new Promise((resolve) => setTimeout(resolve, 170))
      }
    })
  await p.waitForTimeout(500)
  await emit()
  await expect(p.getByText(/2 步 · 虚拟进度/)).toBeVisible()
  await p.getByRole('button', { name: '切换相机' }).click()
  await expect(p.getByText(/相机不可用/)).toBeVisible()
  await emit()
  await expect(p.getByText(/2 步 · 虚拟进度/)).toBeVisible()
})

test('快速放松相机识别三轮三次，自动换步，保存九次动作', async ({ page: p }) => {
  await fakeCamera(p)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.route('**/adapters/vision.ts*', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `export async function openVision(){return {close(){},detect(){
      const pose=document.body.dataset.pose
      const points=Array.from({length:33},(_,i)=>({x:i%2?.65:.35,y:.7,visibility:1}))
      points[7].y=points[8].y=.28
      points[11].y=points[12].y=pose==='shrug'?.39:.47
      points[0].x=pose==='left'?.4:pose==='right'?.6:.5
      if(pose==='spread'){
        points[13].x=.8
        points[14].x=.2
        points[13].y=points[14].y=.47
      }
      return points
    }}}`,
    }),
  )
  await p.goto('/#/study/stretch')
  const area = p.locator('[data-grove]')
  async function pose(name: string, hint: string) {
    await p.evaluate((value) => (document.body.dataset.pose = value), name)
    await expect(area).toContainText(hint, { timeout: 10000 })
  }
  await p.getByRole('button', { name: '开启相机跟练' }).click()
  for (const [start, phases] of [
    ['轻轻耸肩', [['shrug', '双肩放松回位']]],
    ['双臂向两侧展开', [['spread', '双臂放回身侧']]],
    [
      '慢慢转向一侧',
      [
        ['left', '再转向另一侧'],
        ['right', '回到正中完成一次'],
      ],
    ],
  ] as const) {
    await pose('rest', start)
    for (let n = 1; n <= 3; n++) {
      for (const [action, hint] of phases) await pose(action, hint)
      await pose(
        'rest',
        n < 3 ? n + ' / 3 次' : start === '慢慢转向一侧' ? '3 / 3 段完成' : '0 / 3 次',
      )
    }
  }
  await expect(p.locator('html')).toHaveAttribute('data-stopped', '1')
  await p.getByRole('button', { name: '保存记录' }).click()
  await expect(area).toContainText('已保存')
  expect(
    await p.evaluate(
      () => JSON.parse(localStorage.getItem('campus-health.snapshot')!).activities[0],
    ),
  ).toMatchObject({ kind: 'stretch', count: 9, countSource: 'pose' })
})

test('各雪景使用大画面，可固定视角和恢复运镜，静景不加载三维场景', async ({
  page: p,
  isMobile,
}) => {
  const { height, width } = p.viewportSize()!
  for (const path of [
    '/study/stretch',
    '/rest/breathe?scene=snow',
    '/study/wake',
    '/move/walk-scene',
    '/rest/grove',
  ]) {
    await p.goto('/#' + path)
    const scene = p.locator('[data-grove] [data-place]')
    await expect(scene).toBeVisible()
    const box = (await scene.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(height * (isMobile ? 0.37 : 0.59))
    expect(box.width).toBeGreaterThan(width * (isMobile ? 0.86 : 0.46))
    await scene.getByRole('button', { name: '固定视角' }).click()
    await scene.getByRole('button', { name: '恢复运镜' }).click()
    if (path !== '/rest/grove') {
      await p.getByRole('button', { name: '轻量静景' }).click()
      await expect(scene.locator('iframe')).toHaveCount(0)
      await expect(scene.getByText(/静景/)).toBeVisible()
    }
  }
})
