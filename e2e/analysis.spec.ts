import { expect, test, type Locator, type Page } from '@playwright/test'
import { infoDate, openReady, pointIn } from './helpers'

const isMobile = (): boolean => test.info().project.name === 'mobile'
const detail = (page: Page): Locator => page.getByTestId('detail')
const detailValue = (page: Page, label: string): Locator => detail(page).locator(`dt:text-is("${label}") + dd`)

async function press(page: Page, canvas: Locator, xRatio: number, yRatio: number): Promise<void> {
  const { x, y } = await pointIn(canvas, xRatio, yRatio)
  if (isMobile()) {
    await page.touchscreen.tap(x, y)
    // 避免被当作双击
    await page.waitForTimeout(600)
  } else {
    await page.mouse.move(x, y)
    await page.mouse.click(x, y)
  }
}

async function choose(page: Page, name: string): Promise<void> {
  if (await page.getByTestId('menu').isHidden()) await page.getByTestId('tools').click()
  await page.getByTestId('menu').getByRole('button', { name, exact: true }).click()
}

test('区间统计：两次点击显示结果，关闭后消失', async ({ page }) => {
  const canvas = await openReady(page)
  await choose(page, '区間統計')
  await expect(detail(page)).toContainText('始点と終点を選んでください')
  await press(page, canvas, 0.3, 0.3)
  await press(page, canvas, 0.6, 0.3)
  await expect(detailValue(page, '本数')).toHaveText(/^\d+$/)
  await expect(detailValue(page, '前比')).toHaveText(/%\)$/)
  for (const label of ['高値', '安値', '値幅率', '出来高']) await expect(detailValue(page, label)).toHaveText(/\d/)
  await page.getByRole('button', { name: '閉じる' }).click()
  await expect(detail(page)).toBeHidden()
})

test('区间统计：只用键盘完成，数值正确，Esc 取消', async ({ page }) => {
  test.skip(isMobile(), '仅电脑')
  await openReady(page)
  await page.getByTestId('tools').focus()
  await page.keyboard.press('Enter')
  await page.getByTestId('menu').getByRole('button', { name: '区間統計' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(detailValue(page, '期間')).toHaveText('2026-12-21 – 2026-12-25')
  await expect(detailValue(page, '本数')).toHaveText('5')
  await page.keyboard.press('Escape')
  await expect(detail(page)).toBeHidden()
})

test('趋势线：画出、按品种保存、刷新后保留、删除', async ({ page }) => {
  const canvas = await openReady(page)
  const saved = (code: string) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]') as unknown[], `kabu-chart:drawings:${code}`)
  await choose(page, 'トレンドライン')
  await press(page, canvas, 0.3, 0.2)
  await press(page, canvas, 0.6, 0.4)
  await expect.poll(() => saved('DEMO1')).toHaveLength(1)
  await page.locator('#symbol').selectOption('DEMO2')
  await expect(page.getByTestId('quote')).toContainText('815')
  expect(await saved('DEMO2')).toEqual([])
  expect(await saved('DEMO1')).toHaveLength(1)
  await page.reload()
  await expect(page.locator('.cover')).toBeHidden()
  await press(page, canvas, 0.45, 0.3)
  await expect(detail(page)).toContainText('描画を選択中')
  await detail(page).getByRole('button', { name: '削除' }).click()
  await expect.poll(() => saved('DEMO1')).toEqual([])
  await expect(detail(page)).toBeHidden()
})

test('只用键盘画水平线', async ({ page }) => {
  test.skip(isMobile(), '仅电脑')
  await openReady(page)
  await page.getByTestId('tools').focus()
  await page.keyboard.press('Enter')
  await page.getByTestId('menu').getByRole('button', { name: '水平線' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('kabu-chart:drawings:DEMO1') ?? '[]') as { points: { value: number }[] }[])
  expect(saved.map(({ points }) => points[0]?.value)).toEqual([2480])
})

test('画到一半按 Esc 取消，不留下线', async ({ page }) => {
  test.skip(isMobile(), '仅电脑')
  const canvas = await openReady(page)
  await choose(page, 'トレンドライン')
  await expect(detail(page)).toContainText('チャート上の点を選んでください')
  await press(page, canvas, 0.3, 0.2)
  await page.keyboard.press('Escape')
  await press(page, canvas, 0.6, 0.4)
  await press(page, canvas, 0.65, 0.42)
  expect(await page.evaluate(() => localStorage.getItem('kabu-chart:drawings:DEMO1'))).toBeNull()
  await expect(detail(page)).toBeHidden()
})

test('全部删除需要按两次', async ({ page }) => {
  const canvas = await openReady(page)
  await choose(page, '水平線')
  await press(page, canvas, 0.4, 0.3)
  await choose(page, '描画をすべて削除')
  const stored = () => page.evaluate(() => localStorage.getItem('kabu-chart:drawings:DEMO1'))
  expect(await stored()).toContain('horizontalStraightLine')
  await page.getByRole('button', { name: 'もう一度押すと削除' }).click()
  expect(await stored()).toBe('[]')
})

test('同一天多笔买入合并，点开看明细', async ({ page }) => {
  test.skip(isMobile(), '仅电脑')
  const canvas = await openReady(page)
  const box = (await canvas.boundingBox())!
  let x = box.x + box.width - 90
  for (; x > box.x; x -= 2) {
    await page.mouse.move(x, box.y + 60)
    if (await infoDate(page) === '2026-11-20') break
  }
  await expect(page.getByTestId('info')).toContainText('買')
  for (let y = box.y + 60; y < box.y + box.height * 0.6 && await detail(page).isHidden(); y += 15) await page.mouse.click(x, y)
  await expect(detail(page).locator('dd')).toHaveText(['100 @ 2,500', '200 @ 2,490'])
  await expect(detail(page)).toContainText('買 300 @ 2,493.3')
})

test('一目均衡表可以选择并调整参数，刷新后保留', async ({ page }) => {
  await openReady(page)
  await choose(page, '一目均衡表')
  await page.getByLabel('基準').fill('22')
  await page.getByLabel('基準').press('Enter')
  await expect(page.getByLabel('基準')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('先行2')).toBeFocused()
  await page.reload()
  await page.getByTestId('tools').click()
  await expect(page.getByLabel('基準')).toHaveValue('22')
})

test('菜单按钮和输入框不小于 44×44，菜单不超出图表', async ({ page }) => {
  const canvas = await openReady(page)
  await choose(page, '一目均衡表')
  const sizes = await page.getByTestId('menu').locator('button, input').evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect()).filter(({ width, height }) => width < 44 || height < 44).length)
  expect(sizes).toBe(0)
  const [menu, area] = [await page.getByTestId('menu').boundingBox(), await canvas.boundingBox()]
  expect(menu!.y + menu!.height).toBeLessThanOrEqual(area!.y + area!.height + 1)
})

test('使用全部分析功能时没有脚本错误', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()) })
  await page.addInitScript(() => document.addEventListener('kabu-issue', (event) => console.error(JSON.stringify((event as CustomEvent).detail))))
  await openReady(page)
  await choose(page, '一目均衡表')
  await page.keyboard.press('Escape')
  for (let i = 0; i < 6; i += 1) await page.getByTestId('sub-0').click()
  await expect(page.getByTestId('sub-0')).toContainText('信用残')
  for (const name of ['1分', '週', '月', '分時', '日']) await page.getByRole('button', { name, exact: true }).click()
  await page.waitForTimeout(300)
  expect(errors).toEqual([])
})

/** 统计图中某种颜色的像素。alpha 用来区分半透明的云和实线。 */
const countPixels = (page: Page, box: { top: number; bottom: number }, rgb: readonly number[], alpha: readonly [number, number]) =>
  page.locator('.canvas').evaluate((node, { box, rgb, alpha }) => {
    let count = 0
    for (const canvas of node.querySelectorAll('canvas')) {
      const { top, bottom } = canvas.getBoundingClientRect()
      const middle = (top + bottom) / 2
      if (middle < box.top || middle > box.bottom || canvas.width === 0 || canvas.height === 0) continue
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      for (let i = 0; i < data.length; i += 4) {
        const isAlpha = data[i + 3]! >= alpha[0] && data[i + 3]! <= alpha[1]
        if (isAlpha && rgb.every((value, channel) => Math.abs(data[i + channel]! - value) <= 8)) count += 1
      }
    }
    return count
  }, { box, rgb, alpha })

async function paneBoxes(page: Page, canvas: Locator) {
  const plot = (await canvas.boundingBox())!
  const [first, second] = [(await page.getByTestId('sub-0').boundingBox())!, (await page.getByTestId('sub-1').boundingBox())!]
  return { main: { top: plot.y, bottom: first.y - 5 }, sub: { top: first.y, bottom: second.y - 5 } }
}
const UP = [214, 32, 39] as const

test('一目均衡表画出云，切回均线后消失', async ({ page }) => {
  const canvas = await openReady(page)
  const cloud = async () => countPixels(page, (await paneBoxes(page, canvas)).main, UP, [30, 42])
  expect(await cloud()).toBeLessThan(200)
  await choose(page, '一目均衡表')
  await expect.poll(cloud).toBeGreaterThan(3000)
  await choose(page, '移動平均線')
  await expect.poll(cloud).toBeLessThan(200)
})

test('信用残在日线画柱，分钟图不画', async ({ page }) => {
  const canvas = await openReady(page)
  for (let i = 0; i < 6; i += 1) await page.getByTestId('sub-0').click()
  const columns = async () => countPixels(page, (await paneBoxes(page, canvas)).sub, UP, [250, 255])
  await expect.poll(columns).toBeGreaterThan(400)
  await page.getByRole('button', { name: '5分', exact: true }).click()
  await expect.poll(columns).toBeLessThan(150)
})

test('关闭面板后再点同一条线，仍能选中', async ({ page }) => {
  const canvas = await openReady(page)
  await choose(page, '水平線')
  await press(page, canvas, 0.4, 0.3)
  for (let i = 0; i < 2; i += 1) {
    await expect(detail(page)).toContainText('描画を選択中')
    await detail(page).getByRole('button', { name: '閉じる' }).click()
    await expect(detail(page)).toBeHidden()
    await press(page, canvas, 0.5, 0.3)
  }
  await expect(detail(page)).toContainText('描画を選択中')
})

test('画在未来区域的端点收回到最后一根', async ({ page }) => {
  test.skip(isMobile(), '仅电脑')
  const canvas = await openReady(page)
  await choose(page, '一目均衡表')
  await choose(page, 'トレンドライン')
  await press(page, canvas, 0.3, 0.2)
  await press(page, canvas, 0.85, 0.3)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('kabu-chart:drawings:DEMO1') ?? '[]') as { points: { timestamp: number }[] }[])
  expect(saved[0]?.points[1]?.timestamp).toBe(Date.parse('2026-12-25T00:00:00+09:00'))
})

test('查看历史时切换主图指标，不跳回最新', async ({ page }) => {
  test.skip(isMobile(), '仅电脑')
  const canvas = await openReady(page)
  const start = await pointIn(canvas, 0.2)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 600, start.y, { steps: 5 })
  await page.mouse.up()
  await page.waitForTimeout(800)
  const dateAtMiddle = async () => {
    const point = await pointIn(canvas, 0.5)
    await page.mouse.move(point.x + 3, point.y)
    await page.mouse.move(point.x, point.y)
    return infoDate(page)
  }
  const before = await dateAtMiddle()
  await choose(page, '一目均衡表')
  await page.keyboard.press('Escape')
  expect(await dateAtMiddle()).toBe(before)
})
