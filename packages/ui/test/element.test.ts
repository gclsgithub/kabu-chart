// @vitest-environment jsdom
import type { Bar, ChartDataAdapter, ChartIssue, StreamHandlers, SymbolMeta, Trade } from '@kabu-chart/core'
import type { RuleTable } from '@kabu-chart/rules-jp'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { defineKabuChart, KabuChartElement } from '../src/kabu-chart-element'

const START = Date.parse('2026-12-24T00:00:00+09:00')
const DAY = 86_400_000
const CLOSES: Record<string, number> = { A: 105, B: 208 }

const barsOf = (code: string): Bar[] =>
  [0, 1].map((i) => ({ timestamp: START + i * DAY, open: 100, high: 300, low: 90, close: CLOSES[code] ?? 100, volume: 10 }))
const symbolOf = (code: string): SymbolMeta => ({
  code, name: `N-${code}`, market: 'M', tickClass: 'standard', pricePrecision: 0, basePrice: 100, adjusted: true,
})

async function getSymbol(code: string): Promise<SymbolMeta> {
  if (code === 'BAD') throw new Error('symbol service down')
  return symbolOf(code)
}
const getBars: ChartDataAdapter['getBars'] = async ({ code }) => ({ bars: barsOf(code), hasMore: false })

const createAdapter = (overrides: Partial<ChartDataAdapter> = {}) => ({
  ...overrides,
  getSymbol: vi.fn<ChartDataAdapter['getSymbol']>(overrides.getSymbol ?? getSymbol),
  getBars: vi.fn<ChartDataAdapter['getBars']>(overrides.getBars ?? getBars),
})

const issues: ChartIssue[] = []
const settle = () => new Promise((resolve) => setTimeout(resolve, 30))
const part = (chart: KabuChartElement, selector: string) => chart.shadowRoot!.querySelector<HTMLElement>(selector)!
const clickPeriod = (chart: KabuChartElement, id: string) => part(chart, `[data-period="${id}"]`).click()
const pressLeft = (chart: KabuChartElement) =>
  part(chart, '.canvas [tabindex]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))

async function mount(adapter: ChartDataAdapter, symbol = 'A'): Promise<KabuChartElement> {
  const chart = document.createElement('kabu-chart') as KabuChartElement
  chart.setAttribute('persist', 'off')
  chart.setAttribute('symbol', symbol)
  chart.addEventListener('kabu-issue', (event) => issues.push((event as CustomEvent<ChartIssue>).detail))
  chart.adapter = adapter
  document.body.append(chart)
  await settle()
  return chart
}

beforeAll(() => {
  // jsdom 没有 canvas 和布局，这里只提供不出错的替身；绘制结果由 e2e/ 检查
  const context = new Proxy({}, { get: (_, key) => (key === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })
  HTMLCanvasElement.prototype.getContext = (() => context) as never
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never
})
afterEach(() => {
  document.body.replaceChildren()
  issues.length = 0
})

test('组件注册前设置的属性在注册后仍然有效', async () => {
  const early = document.createElement('kabu-chart') as KabuChartElement
  early.setAttribute('persist', 'off')
  early.setAttribute('symbol', 'A')
  document.body.append(early)
  early.adapter = createAdapter()
  defineKabuChart()
  await settle()
  expect(part(early, '.name').textContent).toBe('N-A A')
  expect(part(early, '.quote').textContent).toContain('105')
})

test('新品种加载失败后切换周期，不显示旧品种', async () => {
  const adapter = createAdapter()
  const chart = await mount(adapter)
  chart.setAttribute('symbol', 'BAD')
  await settle()
  adapter.getBars.mockClear()
  clickPeriod(chart, '1w')
  await settle()
  expect(adapter.getBars).not.toHaveBeenCalled()
  expect(part(chart, '.cover').hidden).toBe(false)
  expect(part(chart, '.name').textContent).toBe('BAD')
  expect(part(chart, '.quote').textContent).toBe('')
})

test('新品种等待期间切换周期，完成后按新周期加载新品种', async () => {
  let finish = (): void => undefined
  const adapter = createAdapter({
    getSymbol: (code) => (code === 'B' ? new Promise((resolve) => { finish = () => resolve(symbolOf(code)) }) : Promise.resolve(symbolOf(code))),
  })
  const chart = await mount(adapter)
  chart.setAttribute('symbol', 'B')
  adapter.getBars.mockClear()
  clickPeriod(chart, '1w')
  await settle()
  expect(adapter.getBars).not.toHaveBeenCalled()
  finish()
  await settle()
  expect(adapter.getBars.mock.calls.map(([request]) => request)).toMatchObject([{ code: 'B', period: '1w' }])
  expect(part(chart, '.quote').textContent).toContain('208')
})

test('不理会取消信号的旧品种结果被丢弃', async () => {
  const pending = new Map<string, () => void>()
  const adapter = createAdapter({
    getSymbol: (code) => new Promise((resolve) => pending.set(code, () => resolve(symbolOf(code)))),
  })
  const chart = await mount(adapter)
  chart.setAttribute('symbol', 'B')
  pending.get('B')!()
  await settle()
  pending.get('A')!()
  await settle()
  expect(part(chart, '.name').textContent).toBe('N-B B')
  expect(part(chart, '.quote').textContent).toContain('208')
})

test('新品种的 K 线到达前，不用旧 K 线计算报价', async () => {
  const adapter = createAdapter({
    getBars: ({ code }) => (code === 'B' ? new Promise(() => undefined) : Promise.resolve({ bars: barsOf(code), hasMore: false })),
  })
  const chart = await mount(adapter)
  chart.setAttribute('symbol', 'B')
  await settle()
  chart.setAttribute('locale', 'en')
  pressLeft(chart)
  expect(part(chart, '.quote').textContent).toBe('')
  expect(part(chart, '.info').hidden).toBe(true)
})

test('加载失败时显示原因，且不当作 HTML', async () => {
  const chart = await mount(createAdapter({ getSymbol: async () => { throw new Error('<img src=x> down') } }))
  expect(part(chart, '.cover').textContent).toContain('<img src=x> down')
  expect(part(chart, '.cover img')).toBeNull()
  expect(issues.map((issue) => issue.code)).toEqual(['symbol-failed'])
})

test('流通股数格式错误时上报，光标信息仍可用', async () => {
  const chart = await mount(createAdapter({ getFloatShares: async () => ({}) as never }))
  pressLeft(chart)
  expect(part(chart, '.info').hidden).toBe(false)
  expect(issues.map((issue) => issue.code)).toEqual(['optional-data-failed'])
})

test('早于最后一根的推送不改变报价', async () => {
  let handlers: StreamHandlers | undefined
  const chart = await mount(createAdapter({ subscribeBar: (_, value) => { handlers = value; return () => undefined } }))
  const [older, latest] = barsOf('A') as [Bar, Bar]
  handlers!.onBar({ ...older, close: 111 })
  expect(part(chart, '.quote').textContent).toContain('105')
  handlers!.onBar({ ...latest, close: 112 })
  expect(part(chart, '.quote').textContent).toContain('112')
})

test('移出页面后再放回，不残留旧的面板和提示', async () => {
  const adapter = createAdapter()
  const chart = await mount(adapter)
  pressLeft(chart)
  expect(part(chart, '.info').hidden).toBe(false)
  chart.remove()
  adapter.getSymbol.mockImplementation(() => new Promise(() => undefined))
  document.body.append(chart)
  expect(part(chart, '.info').hidden).toBe(true)
  expect(part(chart, '.quote').textContent).toBe('')
  expect(part(chart, '.cover').hidden).toBe(false)
})

test('有错误的规则表被忽略并上报', async () => {
  const chart = await mount(createAdapter())
  const broken: RuleTable = {
    effectiveFrom: '2020-01-01', source: { url: 'https://example.com', checkedOn: '2020-01-01' },
    ticks: { standard: [{ upTo: null, tick: 1 }], topix500: [{ upTo: null, tick: 1 }] }, limits: [],
  }
  chart.ruleTables = [broken]
  expect(issues).toMatchObject([{ code: 'invalid-rule-table', message: 'limits: 表格为空' }])
})

const tradeOf = (id: string, code: string, timestamp: number): Trade => ({ id, code, timestamp, side: 'buy', price: 100, quantity: 100 })
const cursorRows = (chart: KabuChartElement) => [...part(chart, '.info').querySelectorAll('dt')].map((node) => node.textContent)

test('只显示当前品种的成交，找不到 K 线的成交只上报一次', async () => {
  // 中间缺一天，模拟停牌
  const adapter = createAdapter({ getBars: async ({ code }) => ({ bars: barsOf(code).map((bar, i) => ({ ...bar, timestamp: START + i * 2 * DAY })), hasMore: false }) })
  const chart = await mount(adapter)
  chart.setAttribute('locale', 'zh')
  chart.trades = [tradeOf('own', 'A', START + 2 * DAY + 1), tradeOf('other', 'B', START + 2 * DAY + 1), tradeOf('halted', 'A', START + DAY)]
  clickPeriod(chart, '1w')
  await settle()
  clickPeriod(chart, '1d')
  await settle()
  expect(issues.filter(({ code }) => code === 'unmatched-trade').map(({ message }) => message)).toEqual(['成交 halted 的时刻没有 K 线'])
  pressLeft(chart)
  expect(cursorRows(chart).filter((label) => label === '买')).toHaveLength(1)
  chart.setAttribute('symbol', 'B')
  await settle()
  pressLeft(chart)
  expect(cursorRows(chart).filter((label) => label === '买')).toHaveLength(1)
})

test('无效成交被上报，其余照常', async () => {
  const chart = await mount(createAdapter())
  chart.trades = [tradeOf('', 'A', START), tradeOf('ok', 'A', START + DAY)]
  expect(issues.map(({ code }) => code)).toEqual(['invalid-trade'])
  pressLeft(chart)
  expect(cursorRows(chart)).toContain('買')
})

test('信用残失败或无效时只上报，图表照常', async () => {
  const chart = await mount(createAdapter({ getMarginBalance: async () => [{ date: 'x', long: 1, short: 1 }] }))
  expect(issues).toMatchObject([{ code: 'optional-data-failed', message: '第 1 条信用残无效' }])
  expect(part(chart, '.cover').hidden).toBe(true)
  expect(part(chart, '.quote').textContent).toContain('105')
})

test('一目均衡表参数无效时标出，不改变设置', async () => {
  const chart = await mount(createAdapter())
  part(chart, '[data-testid="tools"]').click()
  part(chart, '[data-key="ICHIMOKU"]').click()
  const inputs = [...chart.shadowRoot!.querySelectorAll<HTMLInputElement>('.params input')]
  expect(inputs.map(({ value }) => value)).toEqual(['9', '26', '52'])
  inputs[0]!.value = '0'
  inputs[0]!.dispatchEvent(new Event('change'))
  expect(inputs[0]!.getAttribute('aria-invalid')).toBe('true')
  part(chart, '[data-key="MA"]').click()
  part(chart, '[data-key="ICHIMOKU"]').click()
  expect(inputs[0]!.value).toBe('9')
})

test('没有 K 线时不能开始画线', async () => {
  const chart = await mount(createAdapter(), 'BAD')
  part(chart, '[data-testid="tools"]').click()
  part(chart, '[data-key="segment"]').click()
  expect(part(chart, '.detail').hidden).toBe(true)
})
