// @vitest-environment jsdom
import { loadDrawings, savePreferences, DEFAULT_PREFERENCES, type Bar, type ChartDataAdapter, type ChartIssue } from '@kabu-chart/core'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import type { ChartExtension, ExtensionHost } from '../src'
import { defineKabuChart, type KabuChartElement } from '../src/kabu-chart-element'

const DAY = 86_400_000
const START = Date.parse('2024-01-01T00:00:00+09:00')
const COUNT = 1200
const all: readonly Bar[] = Array.from({ length: COUNT }, (_, i) =>
  ({ timestamp: START + i * DAY, open: 100, high: 120, low: 90, close: 105, volume: 10 }))
const settle = () => new Promise((resolve) => setTimeout(resolve, 40))
const part = (chart: KabuChartElement, selector: string) => chart.shadowRoot!.querySelector<HTMLElement>(selector)!

let pageSize = 400
const getBars = vi.fn<ChartDataAdapter['getBars']>(async ({ before }) => {
  const older = all.filter((bar) => before === null || bar.timestamp < before)
  return { bars: older.slice(-pageSize), hasMore: older.length > pageSize }
})
const adapter: ChartDataAdapter = {
  getSymbol: async (code) => ({ code, name: code, market: 'M', tickClass: 'standard', pricePrecision: 0, basePrice: 100, adjusted: true }),
  getBars,
}

function spy() {
  const handlers = { onRange: vi.fn(), onCursor: vi.fn(), onSettings: vi.fn(), onBar: vi.fn() }
  let host: ExtensionHost | null = null
  const extension: ChartExtension = { attach: (value) => { host = value; return handlers } }
  return { handlers, extension, host: () => host! }
}

async function mount(attributes: Record<string, string> = {}) {
  const chart = document.createElement('kabu-chart') as KabuChartElement
  for (const [name, value] of Object.entries({ persist: 'off', symbol: 'A', ...attributes })) chart.setAttribute(name, value)
  const { handlers, extension, host } = spy()
  chart.use(extension)
  chart.adapter = adapter
  document.body.append(chart)
  await settle()
  return { chart, handlers, host: host() }
}

beforeAll(() => {
  const context = new Proxy({}, { get: (_, key) => (key === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })
  HTMLCanvasElement.prototype.getContext = (() => context) as never
  // jsdom 没有布局，这里给所有元素固定尺寸
  for (const [name, size] of [['clientWidth', 800], ['clientHeight', 600], ['offsetWidth', 800], ['offsetHeight', 600]] as const) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: () => size })
  }
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never
  defineKabuChart()
})
beforeEach(() => { pageSize = 400; getBars.mockClear() })
afterEach(() => { document.body.replaceChildren(); localStorage.clear() })

test('设置成当前周期时不丢失数据', async () => {
  const { host } = await mount()
  host.setSettings({ period: '1d' })
  await settle()
  expect(host.getState().bars).toHaveLength(400)
  expect(host.getRange()).not.toBeNull()
})

test('改变副图数量时不重新加载，位置不变', async () => {
  const { chart, host } = await mount()
  const range = { start: START + 900 * DAY, end: START + 950 * DAY }
  host.showRange(range)
  getBars.mockClear()
  chart.setAttribute('sub-panes', '1')
  await settle()
  expect(getBars).not.toHaveBeenCalled()
  expect(host.getRange()).toEqual(range)
  expect([part(chart, '[data-testid="sub-0"]').hidden, part(chart, '[data-testid="sub-1"]').hidden]).toEqual([false, true])
  chart.setAttribute('sub-panes', '2')
  expect(part(chart, '[data-testid="sub-1"]').hidden).toBe(false)
})

test('显示一段时间后读回同一段，反复同步不会越来越宽', async () => {
  const { host } = await mount()
  const { host: other } = await mount()
  const first = host.getRange()!
  for (let i = 0; i < 5; i += 1) {
    other.showRange(host.getRange()!)
    host.showRange(other.getRange()!)
  }
  expect(host.getRange()).toEqual(first)
})

test('历史不够时继续加载到目标范围，过程中不通知范围变化', async () => {
  pageSize = 100
  const { host, handlers } = await mount()
  handlers.onRange.mockClear()
  const range = { start: START + 820 * DAY, end: START + 880 * DAY }
  host.showRange(range)
  await settle()
  expect(host.getRange()).toEqual(range)
  expect(handlers.onRange).not.toHaveBeenCalled()
})

test.each(['周期', '品种'])('切换%s后清除远端光标并通知', async (kind) => {
  const { chart, host, handlers } = await mount()
  host.setCursor({ start: all.at(-5)!.timestamp, end: all.at(-4)!.timestamp })
  handlers.onCursor.mockClear()
  if (kind === '周期') host.setSettings({ period: '1w' })
  else chart.setAttribute('symbol', 'B')
  expect(handlers.onCursor.mock.calls).toContainEqual([null, true])
})

test('远端光标取代本地光标时，不当成用户取消', async () => {
  const { chart, host, handlers } = await mount()
  part(chart, '.canvas [tabindex]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
  expect(handlers.onCursor.mock.lastCall).toEqual([{ start: all.at(-1)!.timestamp, end: all.at(-1)!.timestamp + DAY }, false])
  expect(part(chart, '.info').hidden).toBe(false)
  handlers.onCursor.mockClear()
  const span = { start: all.at(-5)!.timestamp, end: all.at(-4)!.timestamp }
  host.setCursor(span)
  expect(handlers.onCursor.mock.calls).toEqual([[span, true]])
  expect(part(chart, '.info').hidden).toBe(true)
})

test('加入页面前改设置：保留已保存的其他设置，改动仍然生效', async () => {
  savePreferences(localStorage, { ...DEFAULT_PREFERENCES, period: '5m', subIndicators: ['KDJ', 'RSI'] })
  const chart = document.createElement('kabu-chart') as KabuChartElement
  const { extension, host } = spy()
  chart.use(extension)
  host().setSettings({ theme: 'dark' })
  chart.setAttribute('symbol', 'A')
  chart.adapter = adapter
  document.body.append(chart)
  await settle()
  expect(host().getState()).toMatchObject({ theme: 'dark', period: '5m' })
  expect(JSON.parse(localStorage.getItem('kabu-chart:preferences')!)).toMatchObject({ theme: 'dark', period: '5m', subIndicators: ['KDJ', 'RSI'] })
})

test('attach 没有返回值的扩展不影响图表；菜单项出错时移除扩展', async () => {
  const { chart } = await mount()
  const issues: ChartIssue[] = []
  chart.addEventListener('kabu-issue', (event) => issues.push((event as CustomEvent<ChartIssue>).detail))
  chart.use({ attach: (host: ExtensionHost) => { host.statusBar.textContent = '内容' } } as unknown as ChartExtension)
  expect(issues).toEqual([])
  chart.use({ attach: (host: ExtensionHost) => { host.setMenuItem({ key: 'x', label: 'x', isPressed: false, onSelect: () => { throw new Error('坏') } }); return {} } })
  part(chart, '[data-key="extension-x"]').click()
  expect(issues).toMatchObject([{ code: 'extension-failed', message: '坏' }])
  expect(part(chart, '[data-key="extension-x"]')).toBeNull()
})

test('两个图表的画线保持一致', async () => {
  const { chart: a } = await mount({ persist: 'on' })
  const { chart: b } = await mount({ persist: 'on' })
  const press = (chart: KabuChartElement, key: string) =>
    part(chart, '.canvas [tabindex]').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  const draw = (chart: KabuChartElement) => {
    part(chart, '[data-testid="tools"]').click()
    part(chart, '[data-key="horizontalStraightLine"]').click()
    press(chart, 'ArrowLeft')
    press(chart, 'Enter')
  }
  draw(a)
  draw(b)
  expect(loadDrawings(localStorage, 'A')).toHaveLength(2)
})
