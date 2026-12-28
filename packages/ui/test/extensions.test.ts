// @vitest-environment jsdom
import type { Bar, ChartDataAdapter, ChartIssue, StreamHandlers } from '@kabu-chart/core'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import type { ExtensionHandlers, ExtensionHost, ExtensionState } from '../src'
import { defineKabuChart, type KabuChartElement } from '../src/kabu-chart-element'

const START = Date.parse('2026-12-24T00:00:00+09:00')
const DAY = 86_400_000
const bars: readonly Bar[] = [0, 1].map((i) => ({ timestamp: START + i * DAY, open: 100, high: 120, low: 90, close: 105 + i, volume: 10 }))
const FLOAT = [{ effectiveFrom: '2026-01-01', shares: 1000 }]

const issues: ChartIssue[] = []
let stream: StreamHandlers | null = null
const settle = () => new Promise((resolve) => setTimeout(resolve, 30))
const part = (chart: KabuChartElement, selector: string) => chart.shadowRoot!.querySelector<HTMLElement>(selector)!

const adapter: ChartDataAdapter = {
  getSymbol: async (code) => ({ code, name: code, market: 'M', tickClass: 'standard', pricePrecision: 0, basePrice: 100, adjusted: true }),
  getBars: async () => ({ bars, hasMore: false }),
  getFloatShares: async () => FLOAT,
  subscribeBar: (_request, handlers) => { stream = handlers; return () => undefined },
}

function spyExtension(onBar = vi.fn<NonNullable<ExtensionHandlers['onBar']>>()) {
  const handlers = {
    onState: vi.fn<(state: ExtensionState) => void>(), onBar, onCursor: vi.fn(), onSettings: vi.fn(), onDetach: vi.fn(),
  }
  let host: ExtensionHost | null = null
  return { handlers, extension: { attach: (value: ExtensionHost) => { host = value; return handlers } }, host: () => host! }
}

async function mount(attributes: Record<string, string> = {}): Promise<KabuChartElement> {
  const chart = document.createElement('kabu-chart') as KabuChartElement
  for (const [name, value] of Object.entries({ persist: 'off', symbol: 'A', ...attributes })) chart.setAttribute(name, value)
  chart.addEventListener('kabu-issue', (event) => issues.push((event as CustomEvent<ChartIssue>).detail))
  chart.adapter = adapter
  document.body.append(chart)
  await settle()
  return chart
}

beforeAll(() => {
  const context = new Proxy({}, { get: (_, key) => (key === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })
  HTMLCanvasElement.prototype.getContext = (() => context) as never
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never
  defineKabuChart()
})
afterEach(() => {
  document.body.replaceChildren()
  issues.length = 0
})

test('扩展得到品种、K 线和流通股数', async () => {
  const chart = await mount()
  const { extension, host } = spyExtension()
  chart.use(extension)
  expect(host().getState()).toMatchObject({ symbol: { code: 'A' }, period: '1d', bars, floatShares: FLOAT, locale: 'ja' })
  expect(await host().loadDailyBars(10, new AbortController().signal)).toEqual(bars)
})

test('加入页面前注册的扩展也会收到加载结果', async () => {
  const { extension, handlers } = spyExtension()
  const chart = document.createElement('kabu-chart') as KabuChartElement
  chart.setAttribute('persist', 'off')
  chart.setAttribute('symbol', 'A')
  chart.use(extension)
  chart.adapter = adapter
  document.body.append(chart)
  await settle()
  expect(handlers.onState.mock.lastCall![0]).toMatchObject({ symbol: { code: 'A' }, bars })
})

test('切换品种时先通知清空，再通知新数据', async () => {
  const chart = await mount()
  const { extension, handlers } = spyExtension()
  chart.use(extension)
  handlers.onState.mockClear()
  chart.setAttribute('symbol', 'B')
  expect(handlers.onState.mock.lastCall![0]).toMatchObject({ symbol: null, bars: [] })
  await settle()
  expect(handlers.onState.mock.lastCall![0]).toMatchObject({ symbol: { code: 'B' }, bars })
})

test('推送的 K 线会通知扩展', async () => {
  const chart = await mount()
  const { extension, handlers } = spyExtension()
  chart.use(extension)
  stream!.onBar({ ...bars[1]!, close: 118 })
  expect(handlers.onBar).toHaveBeenCalledWith(expect.objectContaining({ close: 118 }))
})

test('用户改设置时通知，扩展改设置时不通知', async () => {
  const chart = await mount()
  const { extension, handlers, host } = spyExtension()
  chart.use(extension)
  part(chart, '[data-period="1w"]').click()
  expect(handlers.onSettings.mock.calls).toEqual([[{ period: '1w' }]])
  host().setSettings({ period: '1M', theme: 'dark' })
  expect(handlers.onSettings).toHaveBeenCalledTimes(1)
  expect(host().getState()).toMatchObject({ period: '1M', theme: 'dark' })
})

test('本地光标和远端光标分开标记', async () => {
  const chart = await mount()
  const { extension, handlers, host } = spyExtension()
  chart.use(extension)
  const span = { start: START, end: START + DAY }
  host().setCursor(span)
  expect(handlers.onCursor.mock.calls).toEqual([[span, true]])
  expect(part(chart, '.info').hidden).toBe(true)
  host().setCursor(null)
  expect(handlers.onCursor.mock.lastCall).toEqual([null, true])
})

test('菜单项和面板可以加入，移除扩展后一起消失', async () => {
  const chart = await mount()
  const { extension, handlers, host } = spyExtension()
  const remove = chart.use(extension)
  const onSelect = vi.fn()
  host().setMenuItem({ key: 'x', label: '测试项', isPressed: true, onSelect })
  host().sidePanel.append('内容')
  const item = part(chart, '[data-key="extension-x"]')
  expect([item.textContent, item.getAttribute('aria-pressed')]).toEqual(['测试项', 'true'])
  item.click()
  expect(onSelect).toHaveBeenCalledTimes(1)
  remove()
  expect(part(chart, '[data-key="extension-x"]')).toBeNull()
  expect(part(chart, '.side')).toBeNull()
  expect(handlers.onDetach).toHaveBeenCalledTimes(1)
})

test('某个扩展出错时只移除它，图表和其他扩展继续工作', async () => {
  const chart = await mount()
  const good = spyExtension()
  const bad = spyExtension(vi.fn(() => { throw new Error('坏扩展') }))
  chart.use(bad.extension)
  chart.use(good.extension)
  stream!.onBar({ ...bars[1]!, close: 111 })
  stream!.onBar({ ...bars[1]!, close: 112 })
  expect(issues.filter(({ code }) => code === 'extension-failed')).toMatchObject([{ message: '坏扩展' }])
  expect(bad.handlers.onDetach).toHaveBeenCalledTimes(1)
  expect(good.handlers.onBar).toHaveBeenCalledTimes(2)
  expect(part(chart, '.quote').textContent).toContain('112')
})

test('sub-panes 控制可切换副图的数量，default-period 决定首次周期', async () => {
  const chart = await mount({ 'sub-panes': '1', 'default-period': '1w' })
  expect([...chart.shadowRoot!.querySelectorAll<HTMLElement>('.pane-title')].filter((title) => !title.hidden).length).toBeLessThanOrEqual(1)
  expect(part(chart, '[data-period="1w"]').getAttribute('aria-pressed')).toBe('true')
})
