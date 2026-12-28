import { expect, test, type CDPSession, type Page } from '@playwright/test'
import { infoDate, openReady, pointIn } from './helpers'

test.beforeEach(({}, info) => test.skip(info.project.name !== 'mobile', '仅手机'))

type Point = { x: number; y: number }
const LONG_PRESS_MS = 700

async function touch(session: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]): Promise<void> {
  await session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((point, id) => ({ ...point, id })) })
}

async function longPress(page: Page, session: CDPSession, point: Point): Promise<void> {
  await touch(session, 'touchStart', [point])
  await page.waitForTimeout(LONG_PRESS_MS)
  await touch(session, 'touchEnd', [])
}

test('长按显示信息，松手保留，点空白处取消', async ({ page, context }) => {
  const canvas = await openReady(page)
  const session = await context.newCDPSession(page)
  await longPress(page, session, await pointIn(canvas, 0.3))
  const info = page.getByTestId('info')
  await expect(info).toBeVisible()
  await page.waitForTimeout(300)
  await expect(info).toBeVisible()
  const blank = await pointIn(canvas, 0.7, 0.45)
  await page.touchscreen.tap(blank.x, blank.y)
  await expect(info).toBeHidden()
})

test('单指拖动平移，双指缩放', async ({ page, context }) => {
  const canvas = await openReady(page)
  const session = await context.newCDPSession(page)
  const probe = await pointIn(canvas, 0.3)
  const blank = await pointIn(canvas, 0.7, 0.45)
  const dateAtProbe = async (): Promise<number> => {
    await longPress(page, session, probe)
    const date = Date.parse(await infoDate(page))
    await page.touchscreen.tap(blank.x, blank.y)
    await expect(page.getByTestId('info')).toBeHidden()
    await page.waitForTimeout(600)
    return date
  }
  const initial = await dateAtProbe()
  await touch(session, 'touchStart', [{ x: 80, y: probe.y }])
  for (let x = 100; x <= 300; x += 20) await touch(session, 'touchMove', [{ x, y: probe.y }])
  await touch(session, 'touchEnd', [])
  await page.waitForTimeout(1500)
  const dragged = await dateAtProbe()
  expect(dragged).toBeLessThan(initial)

  await touch(session, 'touchStart', [{ x: 180, y: probe.y }, { x: 220, y: probe.y }])
  for (let step = 1; step <= 10; step += 1) {
    await touch(session, 'touchMove', [{ x: 180 - step * 10, y: probe.y }, { x: 220 + step * 10, y: probe.y }])
  }
  await touch(session, 'touchEnd', [])
  await page.waitForTimeout(600)
  expect(await dateAtProbe()).toBeGreaterThan(dragged)
})

test('按钮不小于 44×44，页面没有横向溢出', async ({ page }) => {
  await openReady(page)
  const sizes = await page.locator('kabu-chart button:visible').evaluateAll((nodes) =>
    nodes.map((node) => { const box = node.getBoundingClientRect(); return { width: box.width, height: box.height } }))
  expect(sizes.length).toBeGreaterThanOrEqual(13)
  for (const { width, height } of sizes) {
    expect(width).toBeGreaterThanOrEqual(44)
    expect(height).toBeGreaterThanOrEqual(44)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('不支持系统全屏时改为铺满网页', async ({ page }) => {
  await page.addInitScript(() => { Element.prototype.requestFullscreen = () => Promise.reject(new Error('unsupported')) })
  await openReady(page)
  await page.getByTestId('fullscreen').click()
  const box = await page.locator('.root').boundingBox()
  expect(box).toMatchObject({ x: 0, y: 0, ...page.viewportSize()! })
  await page.getByTestId('fullscreen').click()
  expect((await page.locator('.root').boundingBox())!.y).toBeGreaterThan(0)
})
