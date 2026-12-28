import { expect, test } from '@playwright/test'
import { infoDate, openDemo, openReady, pointIn } from './helpers'

test('所有周期 1 步切换，并在刷新后恢复', async ({ page }) => {
  await openReady(page)
  for (const name of ['分時', '1分', '5分', '15分', '60分', '週', '月', '日', '5分']) {
    const target = page.getByRole('button', { name, exact: true })
    await target.click()
    await expect(target).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.cover')).toBeHidden()
  }
  await page.reload()
  await expect(page.getByRole('button', { name: '5分', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('分时默认显示最后一个交易日全天', async ({ page }) => {
  const canvas = await openReady(page)
  await page.getByRole('button', { name: '分時', exact: true }).click()
  await expect(page.locator('.cover')).toBeHidden()
  const point = await pointIn(canvas, 0.03)
  await page.mouse.move(point.x, point.y)
  expect(await infoDate(page)).toMatch(/^2026-12-25 09:/)
})

test('点副图标题直接换指标，并在刷新后恢复', async ({ page }) => {
  await openReady(page)
  await expect(page.getByTestId('sub-0')).toHaveText('VOL ▸')
  await page.getByTestId('sub-0').click()
  await expect(page.getByTestId('sub-0')).toHaveText('MACD ▸')
  await page.reload()
  await expect(page.getByTestId('sub-0')).toHaveText('MACD ▸')
})

test('两个副图标题位于各自面板内', async ({ page }) => {
  await openReady(page)
  const first = await page.getByTestId('sub-0').boundingBox()
  const second = await page.getByTestId('sub-1').boundingBox()
  const plot = await page.locator('.canvas').boundingBox()
  expect(first!.y).toBeGreaterThan(plot!.y + plot!.height * 0.3)
  expect(second!.y - first!.y).toBeGreaterThan(60)
})

test('首次加载失败后可以重试', async ({ page }) => {
  await openDemo(page, 'failFirst=1')
  await expect(page.locator('.cover')).toContainText('データを読み込めませんでした')
  await page.getByRole('button', { name: '再試行' }).click()
  await expect(page.locator('.cover')).toBeHidden()
  await expect(page.getByTestId('quote')).toContainText('2,480')
})

test('快速切换品种时只显示最后选择的品种', async ({ page }) => {
  await openReady(page, 'delay=150')
  await page.locator('#symbol').selectOption('DEMO2')
  await page.waitForTimeout(200)
  await page.locator('#symbol').selectOption('DEMO1')
  await page.waitForTimeout(50)
  await page.locator('#symbol').selectOption('DEMO2')
  await expect(page.locator('.name')).toContainText('DEMO2')
  await expect(page.getByTestId('quote')).toContainText('815')
  await page.waitForTimeout(500)
  await expect(page.getByTestId('quote')).toContainText('815')
})

test('行情中断时显示提示和最后更新时间', async ({ page }) => {
  await openReady(page)
  await page.locator('#interrupt').click()
  await expect(page.locator('.notice')).toHaveText(/株価の更新が中断しています。最終更新 \d{2}:\d{2}:\d{2}/)
})

test('切换语言立即生效', async ({ page }) => {
  await openReady(page)
  await page.locator('#locale').selectOption('zh')
  await expect(page.getByRole('button', { name: '分时', exact: true })).toBeVisible()
})

test('主题和配色可以切换', async ({ page }) => {
  await openReady(page)
  const variable = (name: string) => page.locator('.root').evaluate((node, key) => getComputedStyle(node).getPropertyValue(key), name)
  const before = { surface: await variable('--surface'), down: await variable('--down') }
  await page.getByTestId('theme').click()
  expect(await variable('--surface')).not.toBe(before.surface)
  await page.getByTestId('color').click()
  expect(await variable('--down')).not.toBe(before.down)
})

test('页面没有脚本错误', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()) })
  await openReady(page)
  await page.getByRole('button', { name: '分時', exact: true }).click()
  await page.locator('#symbol').selectOption('DEMO2')
  await expect(page.getByTestId('quote')).toContainText('815')
  expect(errors).toEqual([])
})

test('压力模式使用 5000 根 K 线和 3 个副图', async ({ page }) => {
  await openReady(page, 'bench=1')
  await page.locator('#benchmark').click()
  await expect(page.locator('#result')).toHaveText(/^5000 bars, 3 sub-panes: [\d.]+ fps, p95 [\d.]+ ms/, { timeout: 10_000 })
})
