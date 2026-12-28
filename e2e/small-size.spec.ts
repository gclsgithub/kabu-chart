import { expect, test } from '@playwright/test'
import { infoValue, openReady, pointIn } from './helpers'

const resize = (page: import('@playwright/test').Page, height: number, width = 440): Promise<void> =>
  page.locator('kabu-chart').evaluate((node, size) => { Object.assign((node as HTMLElement).style, { flex: 'none', minHeight: '0', height: `${size.height}px`, width: `${size.width}px` }) }, { height, width })

/** 主图高度等于第一个副图标题的位置 */
const mainHeight = async (page: import('@playwright/test').Page): Promise<number> =>
  (await page.locator('.pane-title').first().boundingBox())!.y - (await page.locator('.canvas').boundingBox())!.y

test('图表很矮时，主图不被副图挤掉；变高后恢复', async ({ page }) => {
  await openReady(page)
  await resize(page, 700, 380)
  await page.waitForTimeout(300)
  const normal = await mainHeight(page)
  await resize(page, 240, 380)
  await expect.poll(() => mainHeight(page)).toBeLessThan(200)
  expect(await mainHeight(page)).toBeGreaterThan(90)
  await resize(page, 700, 380)
  await expect.poll(() => mainHeight(page)).toBe(normal)
})

test('图表很矮时，周期按钮保持完整，菜单里的每一项都点得到', async ({ page }) => {
  await openReady(page)
  await resize(page, 200, 380)
  const toolbar = (await page.locator('.toolbar').boundingBox())!
  expect(toolbar.height).toBeGreaterThanOrEqual(44)
  await page.getByTestId('tools').click()
  await page.locator('[data-key="theme"]').click()
  await expect(page.getByTestId('menu')).toBeVisible()
})

test('图表较矮时，信息面板不被截断', async ({ page, isMobile }) => {
  test.skip(isMobile, '悬停')
  const canvas = await openReady(page)
  await resize(page, 330)
  await page.waitForTimeout(200)
  const point = await pointIn(canvas, 0.3)
  await page.mouse.move(point.x, point.y)
  await expect(infoValue(page, '出来高')).toBeVisible()
  const info = (await page.getByTestId('info').boundingBox())!
  const plot = (await canvas.boundingBox())!
  expect(info.y + info.height).toBeLessThanOrEqual(plot.y + plot.height)
})

test('区间统计和信息面板同时显示时互不遮挡', async ({ page, isMobile }) => {
  test.skip(isMobile, '悬停')
  const canvas = await openReady(page)
  await resize(page, 560, 900)
  await page.waitForTimeout(200)
  await page.getByTestId('tools').click()
  await page.locator('[data-key="range"]').click()
  for (const ratio of [0.4, 0.7]) {
    const { x, y } = await pointIn(canvas, ratio)
    await page.mouse.move(x, y)
    await page.mouse.click(x, y)
    await page.waitForTimeout(600)
  }
  const isApart = async (): Promise<boolean> => {
    const detail = (await page.getByTestId('detail').boundingBox())!
    const info = (await page.getByTestId('info').boundingBox())!
    return info.x >= detail.x + detail.width || info.y >= detail.y + detail.height || info.y + info.height <= detail.y
  }
  // 点完第二下，鼠标不动
  expect(await isApart()).toBe(true)
  const { x, y } = await pointIn(canvas, 0.8)
  await page.mouse.move(x, y)
  expect(await isApart()).toBe(true)
})

test('K 线很少时，光标在左侧空白处，信息面板不盖住右边的 K 线', async ({ page, isMobile }) => {
  test.skip(isMobile, '悬停')
  const canvas = await openReady(page)
  await page.locator('kabu-chart').evaluate((node) => {
    const start = Date.parse('2026-12-21T00:00:00+09:00')
    const bars = [0, 1, 2].map((day) => ({ timestamp: start + day * 86_400_000, open: 100, high: 110, low: 95, close: 105, volume: 10 }))
    Object.assign(node, {
      adapter: {
        getSymbol: async (code: string) => ({ code, name: code, market: 'DEMO', tickClass: 'standard', pricePrecision: 0, basePrice: 100, adjusted: true }),
        getBars: async () => ({ bars, hasMore: false }),
      },
    })
  })
  await expect(page.getByTestId('quote')).toContainText('105')
  const { x, y } = await pointIn(canvas, 0.2)
  await page.mouse.move(x, y)
  await expect(page.getByTestId('info')).toBeVisible()
  await expect(page.getByTestId('info')).toHaveAttribute('data-side', 'left')
})
