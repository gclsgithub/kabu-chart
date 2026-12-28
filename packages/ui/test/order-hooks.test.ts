// @vitest-environment jsdom
import type { Bar, ChartDataAdapter, StreamHandlers } from '@kabu-chart/core'
import type { RuleTable } from '@kabu-chart/rules-jp'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import type { ExtensionHost, ExtensionState } from '../src'
import { defineKabuChart, type KabuChartElement } from '../src/kabu-chart-element'

const START = Date.parse('2026-01-01T00:00:00+09:00')
const bars: readonly Bar[] = Array.from({ length: 60 }, (_, i) =>
  ({ timestamp: START + i * 86_400_000, open: 100, high: 120, low: 90, close: 105, volume: 10 }))
/** 虚构数值，只用来测试，不是东证规则 */
const TABLE: RuleTable = {
  effectiveFrom: '2000-01-01', source: { url: 'https://example.com/fictional', checkedOn: '2000-01-01' },
  ticks: { standard: [{ upTo: null, tick: 5 }], topix500: [{ upTo: null, tick: 1 }] }, limits: [{ below: null, limit: 30 }],
}
let stream: StreamHandlers | null = null
const adapter: ChartDataAdapter = {
  getSymbol: async (code) => ({ code, name: code, market: 'M', tickClass: 'standard', pricePrecision: 0, basePrice: 100, adjusted: true }),
  getBars: async () => ({ bars, hasMore: false }),
  subscribeBar: (_request, handlers) => { stream = handlers; return () => undefined },
}
/** 比惯性滑动的判断时间长，保证图表已经静止 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 120))

async function mount(tables: readonly RuleTable[] = []) {
  const chart = document.createElement('kabu-chart') as KabuChartElement
  chart.setAttribute('persist', 'off')
  chart.setAttribute('symbol', 'A')
  chart.ruleTables = tables
  chart.adapter = adapter
  const handlers = { onTap: vi.fn<(price: number) => void>(), onState: vi.fn<(state: ExtensionState) => void>() }
  let host: ExtensionHost | null = null
  chart.use({ attach: (value) => { host = value; return handlers } })
  document.body.append(chart)
  await settle()
  const surface = chart.shadowRoot!.querySelector<HTMLElement>('.canvas [tabindex]')!
  const pointer = (type: string, x: number, y: number, options: PointerEventInit = {}) =>
    surface.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, isPrimary: true, bubbles: true, ...options }))
  return { chart, handlers, host: host! as ExtensionHost, pointer }
}

beforeAll(() => {
  const context = new Proxy({}, { get: (_, key) => (key === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })
  HTMLCanvasElement.prototype.getContext = (() => context) as never
  for (const [name, size] of [['clientWidth', 800], ['clientHeight', 600], ['offsetWidth', 800], ['offsetHeight', 600]] as const) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: () => size })
  }
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never
  defineKabuChart()
})
afterEach(() => document.body.replaceChildren())

test('扩展得到规则表、当日涨跌停价格和行情状态', async () => {
  const { host, handlers } = await mount([TABLE])
  expect(host.getState()).toMatchObject({ ruleTable: TABLE, priceLimits: { upper: 130, lower: 70 }, streamStatus: 'live' })
  stream!.onStatus('interrupted')
  expect(handlers.onState.mock.lastCall![0].streamStatus).toBe('interrupted')
  stream!.onStatus('live')
  expect(handlers.onState.mock.lastCall![0].streamStatus).toBe('live')
})

test('行情中断后换周期或品种，在确认恢复前仍为中断', async () => {
  const { chart, host } = await mount()
  const status = () => host.getState().streamStatus
  stream!.onStatus('interrupted')
  host.setSettings({ period: '1w' })
  await settle()
  expect(status()).toBe('interrupted')
  chart.setAttribute('symbol', 'B')
  await settle()
  expect(status()).toBe('interrupted')
  // 重新订阅后收到推送，说明行情已恢复
  stream!.onBar({ ...bars.at(-1)!, timestamp: bars.at(-1)!.timestamp + 86_400_000 })
  expect(status()).toBe('live')
})

test('没有规则表时不猜测涨跌停价格', async () => {
  const { chart, host, handlers } = await mount()
  expect(host.getState()).toMatchObject({ ruleTable: null, priceLimits: null })
  chart.ruleTables = [TABLE]
  expect(handlers.onState.mock.lastCall![0].priceLimits).toEqual({ upper: 130, lower: 70 })
})

test('轻点主图时通知价格', async () => {
  const { handlers, pointer } = await mount()
  pointer('pointerdown', 300, 100)
  pointer('pointerup', 302, 101)
  pointer('pointerdown', 300, 200)
  pointer('pointerup', 300, 200)
  await settle()
  const [[upper], [lower]] = handlers.onTap.mock.calls as [[number], [number]]
  expect(upper).toBeGreaterThan(lower)
  expect(lower).toBeGreaterThan(0)
})

test('拖动后图表还在滑动时，轻点只是让它停下', async () => {
  const { host, handlers, pointer } = await mount()
  pointer('pointerdown', 300, 100)
  host.showRange({ start: bars[5]!.timestamp, end: bars[30]!.timestamp })
  pointer('pointerup', 400, 100)
  pointer('pointerdown', 300, 100)
  pointer('pointerup', 300, 100)
  await settle()
  expect(handlers.onTap).not.toHaveBeenCalled()
})

test('不是用户拖动引起的移动，不影响紧接着的轻点', async () => {
  const { host, handlers, pointer } = await mount()
  // 下单面板变高使图表改变尺寸时，也会这样移动
  host.showRange({ start: bars[5]!.timestamp, end: bars[30]!.timestamp })
  pointer('pointerdown', 300, 100)
  pointer('pointerup', 300, 100)
  await settle()
  expect(handlers.onTap).toHaveBeenCalledOnce()
})

test('拖动、右键、多指、副图和画线都不算轻点', async () => {
  const { chart, handlers, pointer } = await mount()
  const tap = (from: [number, number], to = from, options = {}) => { pointer('pointerdown', ...from, options); pointer('pointerup', ...to, options) }
  tap([300, 100], [340, 100])
  tap([300, 100], [300, 100], { button: 2 })
  tap([300, 100], [300, 100], { isPrimary: false })
  tap([300, 590])
  chart.shadowRoot!.querySelector<HTMLElement>('[data-testid="tools"]')!.click()
  tap([300, 100]) // 只是关闭菜单
  chart.shadowRoot!.querySelector<HTMLElement>('[data-testid="tools"]')!.click()
  chart.shadowRoot!.querySelector<HTMLElement>('[data-key="segment"], [data-key="straightLine"], [data-key="horizontalStraightLine"]')!.click()
  tap([300, 100])
  await settle()
  expect(handlers.onTap).not.toHaveBeenCalled()
})

test('长按显示光标，不算轻点', async () => {
  const { handlers, pointer } = await mount()
  const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
  pointer('pointerdown', 300, 100)
  now.mockReturnValue(1600)
  pointer('pointerup', 300, 100)
  now.mockRestore()
  await settle()
  expect(handlers.onTap).not.toHaveBeenCalled()
})

test('每个扩展有自己的图层，移除扩展时一起移除', async () => {
  const { chart } = await mount()
  const remove = chart.use({ attach: (host) => { host.layer.textContent = '价格线'; return {} } })
  const layers = () => [...chart.shadowRoot!.querySelectorAll('.stage .layer')].map((node) => node.textContent)
  expect(layers()).toEqual(['', '价格线'])
  remove()
  expect(layers()).toEqual([''])
})
