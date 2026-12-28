import { expect, type Locator, type Page } from '@playwright/test'

export async function openDemo(page: Page, query = ''): Promise<void> {
  await page.goto(`/?live=off&${query}`)
}

export async function openReady(page: Page, query = ''): Promise<Locator> {
  await openDemo(page, query)
  await expect(page.getByTestId('quote')).toContainText('2,480')
  await expect(page.locator('.cover')).toBeHidden()
  return page.locator('.canvas')
}

export async function pointIn(target: Locator, xRatio: number, yRatio = 0.25): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox()
  if (!box) throw new Error('图表不可见')
  return { x: box.x + box.width * xRatio, y: box.y + box.height * yRatio }
}

export const infoValue = (page: Page, label: string): Locator =>
  page.getByTestId('info').locator(`dt:text-is("${label}") + dd`)

export const infoDate = async (page: Page): Promise<string> => (await infoValue(page, '日時').textContent()) ?? ''
