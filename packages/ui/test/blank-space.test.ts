// @vitest-environment jsdom
import type { Bar, ChartDataAdapter } from '@kabu-chart/core'
import type { Chart } from 'klinecharts'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { defineKabuChart, type KabuChartElement } from '../src/kabu-chart-element'

/** 保存 KLineChart 实例，用来读取 K 线的像素位置 */
const created = vi.hoisted(() => ({ charts: [] as unknown[] }))
vi.mock('klinecharts', async (load) => {
  const library = await load<typeof import('klinecharts')>()
  return {
    ...library,
    init: (...args: Parameters<typeof library.init>) => {
      const chart = library.init(...args)
      created.charts.push(chart)
      return chart
    },
  }
})

const DAY = 86_400_000
const START = Date.parse('2020-01-01T00:00:00+09:00')
const RIGHT_OFFSET = 12
const barsOf = (count: number, start = START): readonly Bar[] => Array.from({ length: count }, (_, i) =>
  ({ timestamp: start + i * DAY, open: 100, high: 120, low: 90, close: 105, volume: 10 }))
const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

async function mount(count: number, older: readonly Bar[] = []) {
  const element = document.createElement('kabu-chart') as KabuChartElement
  element.setAttribute('persist', 'off')
  element.setAttribute('symbol', 'A')
  const adapter: ChartDataAdapter = {
    getSymbol: async (code) => ({ code, name: code, market: 'M', tickClass: 'standard', pricePrecision: 0, basePrice: 100, adjusted: true }),
    getBars: async ({ before }) => (before === null ? { bars: barsOf(count), hasMore: older.length > 0 } : { bars: older, hasMore: false }),
    subscribeBar: () => () => undefined,
  }
  element.adapter = adapter
  document.body.append(element)
  await settle()
  const chart = created.charts.at(-1) as Chart
  const width = () => chart.getSize('candle_pane', 'main')!.width
  const xOf = (index: number) => (chart.convertToPixel({ dataIndex: index }, { paneId: 'candle_pane' }) as { x: number }).x
  /** 最早一根左侧和最新一根右侧的空白，单位为像素 */
  const blanks = () => {
    const half = chart.getBarSpace().bar / 2
    return { left: xOf(0) - half, right: width() - xOf(chart.getDataList().length - 1) - half }
  }
  const zoomOut = async (times: number, x = 200) => {
    for (let i = 0; i < times; i += 1) chart.zoomAtCoordinate(0.8, { x, y: 100 })
    await settle()
  }
  const showIchimoku = async () => {
    element.shadowRoot!.querySelector<HTMLElement>('[data-testid="tools"]')!.click()
    element.shadowRoot!.querySelector<HTMLElement>('[data-key="ICHIMOKU"]')!.click()
    await settle()
  }
  return { chart, blanks, zoomOut, width, showIchimoku }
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

test('以左侧为中心缩小时，最新一根不离开右边缘', async () => {
  const { blanks, zoomOut } = await mount(3000)
  await zoomOut(5)
  expect(blanks().right).toBeLessThanOrEqual(RIGHT_OFFSET + 1)
  expect(blanks().left).toBeLessThanOrEqual(1)
})

test('缩小到全部 K 线铺满为止，两侧不留空白', async () => {
  const { blanks, zoomOut } = await mount(300)
  await zoomOut(20)
  expect(blanks().right).toBeLessThanOrEqual(RIGHT_OFFSET + 1)
  expect(Math.abs(blanks().left)).toBeLessThanOrEqual(1)
})

test('有更早的历史时先补充，然后可以继续缩小', async () => {
  const { chart, blanks, zoomOut } = await mount(300, barsOf(300, START - 300 * DAY))
  await zoomOut(20)
  expect(chart.getDataList()).toHaveLength(600)
  const before = chart.getBarSpace().bar
  await zoomOut(20)
  expect(chart.getBarSpace().bar).toBeLessThan(before)
  expect(Math.abs(blanks().left)).toBeLessThanOrEqual(1)
  expect(blanks().right).toBeLessThanOrEqual(RIGHT_OFFSET + 1)
})

test('不能把 K 线拖出画面', async () => {
  const { chart, blanks } = await mount(300)
  chart.scrollByDistance(10_000)
  expect(Math.abs(blanks().left)).toBeLessThanOrEqual(1)
  chart.scrollByDistance(-20_000)
  expect(blanks().right).toBeLessThanOrEqual(RIGHT_OFFSET + 1)
})

test('K 线很少时保持默认宽度，靠右显示', async () => {
  const { chart, blanks, zoomOut } = await mount(10)
  await zoomOut(10)
  expect(chart.getBarSpace().bar).toBe(8)
  expect(blanks().right).toBeLessThanOrEqual(RIGHT_OFFSET + 1)
})

test('一目均衡表缩小后，未来的云仍有位置', async () => {
  const { chart, blanks, zoomOut, width, showIchimoku } = await mount(3000)
  await showIchimoku()
  await zoomOut(5)
  const cloud = 25 * chart.getBarSpace().bar
  expect(blanks().right).toBeGreaterThanOrEqual(Math.min(cloud, width() * 0.3) - 1)
  expect(blanks().right).toBeLessThanOrEqual(RIGHT_OFFSET + 26 * chart.getBarSpace().bar + 1)
})

test('一目均衡表缩小到铺满时，左侧也不留空白', async () => {
  const { blanks, zoomOut, showIchimoku } = await mount(300)
  await showIchimoku()
  await zoomOut(20)
  expect(Math.abs(blanks().left)).toBeLessThanOrEqual(1)
  expect(blanks().right).toBeGreaterThan(RIGHT_OFFSET + 20)
})
