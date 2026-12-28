import { expect, test, type Locator, type Page } from '@playwright/test'
import { infoDate, infoValue, openReady, pointIn } from './helpers'

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', '仅电脑'))

test('悬停 1 步显示完整信息，面板在另一侧，移出后消失', async ({ page }) => {
  const canvas = await openReady(page)
  const left = await pointIn(canvas, 0.2)
  await page.mouse.move(left.x, left.y)
  const info = page.getByTestId('info')
  await expect(info).toBeVisible()
  await expect(info).toHaveAttribute('data-side', 'right')
  await expect(info.locator('dt')).toHaveCount(13)
  await expect(infoValue(page, '回転率')).toHaveText(/%$/)
  await expect(infoValue(page, 'MA60')).toHaveText(/\d/)
  const right = await pointIn(canvas, 0.8)
  await page.mouse.move(right.x, right.y)
  await expect(info).toHaveAttribute('data-side', 'left')
  await page.mouse.move(2, 2)
  await expect(info).toBeHidden()
})

test('方向键逐根移动，Esc 取消', async ({ page }) => {
  await openReady(page)
  await page.getByRole('application').focus()
  await page.keyboard.press('ArrowLeft')
  expect(await infoDate(page)).toBe('2026-12-25')
  await page.keyboard.press('ArrowLeft')
  expect(await infoDate(page)).toBe('2026-12-24')
  await page.keyboard.press('ArrowLeft')
  expect(await infoDate(page)).toBe('2026-12-23')
  await page.keyboard.press('ArrowRight')
  expect(await infoDate(page)).toBe('2026-12-24')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('info')).toBeHidden()
})

test('方向键移出屏幕时图表跟随，每次只移动一根', async ({ page }) => {
  await openReady(page)
  await page.getByRole('application').focus()
  const dates: string[] = []
  for (let i = 0; i < 260; i += 1) {
    await page.keyboard.press('ArrowLeft')
    dates.push(await infoDate(page))
  }
  const weekdays: string[] = []
  for (let day = Date.parse('2026-12-25'); weekdays.length < 260; day -= 86_400_000) {
    if (![0, 6].includes(new Date(day).getUTCDay())) weekdays.push(new Date(day).toISOString().slice(0, 10))
  }
  expect(dates).toEqual(weekdays)
})

async function dateAt(page: Page, canvas: Locator, xRatio: number): Promise<number> {
  const point = await pointIn(canvas, xRatio)
  await page.mouse.move(point.x + 1, point.y)
  await page.mouse.move(point.x, point.y)
  return Date.parse(await infoDate(page))
}

test('滚轮以光标为中心缩放', async ({ page }) => {
  const canvas = await openReady(page)
  const spanBefore = (await dateAt(page, canvas, 0.7)) - (await dateAt(page, canvas, 0.3))
  const before = await dateAt(page, canvas, 0.5)
  for (let i = 0; i < 10; i += 1) await page.mouse.wheel(0, -100)
  await expect.poll(async () => (await dateAt(page, canvas, 0.7)) - (await dateAt(page, canvas, 0.3))).toBeLessThan(spanBefore * 0.9)
  expect(Math.abs((await dateAt(page, canvas, 0.5)) - before) / 86_400_000).toBeLessThanOrEqual(4)
})

test('键盘聚焦图表时有可见边框，鼠标点击时没有', async ({ page }) => {
  const canvas = await openReady(page)
  const outline = () => canvas.evaluate((node) => getComputedStyle(node).outlineStyle)
  await page.getByRole('button', { name: '月', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('application')).toBeFocused()
  expect(await outline()).toBe('solid')
  await page.getByTestId('fullscreen').focus()
  const point = await pointIn(canvas, 0.5)
  await page.mouse.click(point.x, point.y)
  expect(await outline()).toBe('none')
})

test('上下键改变缩放', async ({ page }) => {
  const canvas = await openReady(page)
  await page.getByRole('application').focus()
  const spanOf = async (): Promise<number> => {
    const a = await pointIn(canvas, 0.2)
    const b = await pointIn(canvas, 0.6)
    await page.mouse.move(a.x, a.y)
    const first = Date.parse(await infoDate(page))
    await page.mouse.move(b.x, b.y)
    return Date.parse(await infoDate(page)) - first
  }
  const initial = await spanOf()
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowUp')
  const zoomedIn = await spanOf()
  for (let i = 0; i < 8; i += 1) await page.keyboard.press('ArrowDown')
  expect(zoomedIn).toBeLessThan(initial)
  expect(await spanOf()).toBeGreaterThan(zoomedIn)
})

test('拖到最左边时继续加载；失败时保留图表并可重试', async ({ page }) => {
  const canvas = await openReady(page, 'failHistory=2')
  await page.getByRole('button', { name: '日', exact: true }).focus()
  const from = await pointIn(canvas, 0.1)
  const to = await pointIn(canvas, 0.9)
  const dragRight = async (times: number): Promise<void> => {
    for (let i = 0; i < times; i += 1) {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(to.x, to.y, { steps: 4 })
      await page.mouse.up()
    }
  }
  await dragRight(8)
  await expect(page.locator('.notice')).toContainText('過去データを読み込めませんでした')
  await expect(page.locator('.cover')).toBeHidden()
  // 行情同时中断时，两条提示都要显示，重试按钮仍然可用
  await page.locator('#interrupt').click()
  await expect(page.locator('.notice')).toContainText('株価の更新が中断しています')
  await expect(page.locator('.notice')).toContainText('過去データを読み込めませんでした')
  await page.getByRole('button', { name: '再試行' }).click()
  await expect(page.locator('.notice')).not.toContainText('過去データを読み込めませんでした')
  await dragRight(8)
  await page.mouse.move(from.x + 5, from.y)
  expect(Date.parse(await infoDate(page))).toBeLessThan(Date.parse('2024-06-01'))
})

test('工具栏可以只用键盘操作', async ({ page }) => {
  await openReady(page)
  await page.getByRole('button', { name: '週', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: '週', exact: true })).toHaveAttribute('aria-pressed', 'true')
})
