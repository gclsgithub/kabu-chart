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

async function mount(tables: readonly RuleTable[] = [], source: ChartDataAdapter = adapter) {
  const chart = document.createElement('kabu-chart') as KabuChartElement
  chart.setAttribute('persist', 'off')
  chart.setAttribute('symbol', 'A')
  chart.ruleTables = tables
  chart.adapter = source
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
const frames = { requestAnimationFrame, cancelAnimationFrame }
afterEach(() => {
  document.body.replaceChildren()
  for (const [name, value] of Object.entries(frames)) vi.stubGlobal(name, value)
})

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

/** 用 KLineChart 真正的触摸惯性。delay 是松手后多久再轻点 */
test.each([[8, 30], [8, 2200], [40, 30], [40, 1700]])('拖动后图表还在滑动时，轻点只是让它停下（K 线宽 %i，%i 毫秒后）', async (barWidth, delay) => {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  // jsdom 传给动画的时间与 performance.now() 起点不同
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => setTimeout(() => run(performance.now()), 16))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
  const many = Array.from({ length: 500 }, (_, i) => ({ ...bars[0]!, timestamp: START + i * 86_400_000 }))
  const { host, handlers, chart } = await mount([], { ...adapter, getBars: async () => ({ bars: many, hasMore: false }) })
  host.showRange({ start: many[499 - Math.floor(780 / barWidth)]!.timestamp, end: many[499]!.timestamp + 86_400_000 })
  await wait(150)
  const target = chart.shadowRoot!.querySelector<HTMLElement>('.canvas [tabindex] canvas')!
  const finger = (pointerType: string, touchType: string, x: number) => {
    if (pointerType) target.dispatchEvent(new PointerEvent(pointerType, { clientX: x, clientY: 200, isPrimary: true, bubbles: true, composed: true }))
    const touch = { identifier: 1, target, clientX: x, clientY: 200, pageX: x, pageY: 200, screenX: x, screenY: 200 }
    const active = touchType === 'touchend' ? [] : [touch]
    target.dispatchEvent(Object.defineProperties(new Event(touchType, { bubbles: true, composed: true, cancelable: true }), {
      touches: { value: active }, targetTouches: { value: active }, changedTouches: { value: [touch] },
    }))
  }
  finger('pointerdown', 'touchstart', 200)
  for (let x = 230; x <= 440; x += 30) {
    await wait(12)
    finger('', 'touchmove', x)
  }
  finger('pointerup', 'touchend', 440)
  await wait(delay)
  finger('pointerdown', 'touchstart', 300)
  finger('pointerup', 'touchend', 300)
  await wait(120)
  expect(handlers.onTap).not.toHaveBeenCalled()
  // 停下以后可以正常选价格
  await wait(600)
  finger('pointerdown', 'touchstart', 300)
  finger('pointerup', 'touchend', 300)
  await wait(120)
  expect(handlers.onTap).toHaveBeenCalledOnce()
})

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
function drawing(chart: KabuChartElement) {
  const find = (selector: string) => chart.shadowRoot!.querySelector<HTMLElement>(selector)!
  const target = find('.canvas [tabindex] canvas')
  return {
    start: () => { find('[data-testid="tools"]').click(); find('[data-key="horizontalStraightLine"]').click() },
    isSelected: () => find('.detail')?.hidden === false,
    key: (key: string) => find('.canvas [tabindex]').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
    click: async (y: number) => {
      const init = { clientX: 300, clientY: y, isPrimary: true, bubbles: true, composed: true, button: 0 }
      target.dispatchEvent(new MouseEvent('mousemove', init))
      await wait(30)
      for (const step of ['down', 'up']) {
        target.dispatchEvent(new PointerEvent(`pointer${step}`, init))
        target.dispatchEvent(new MouseEvent(`mouse${step}`, init))
      }
      await wait(60)
    },
  }
}

test('连续点两次画线不选价格；点空白处只取消选中，再点一次才选价格', async () => {
  const { chart, handlers } = await mount()
  const { start, click, isSelected } = drawing(chart)
  start()
  await click(200)
  await wait(700)
  await click(200)
  await click(200)
  expect(isSelected()).toBe(true)
  await wait(700)
  await click(120)
  expect(isSelected()).toBe(false)
  expect(handlers.onTap).not.toHaveBeenCalled()
  await wait(700)
  await click(120)
  expect(handlers.onTap).toHaveBeenCalledOnce()
})

test('用键盘画的线也一样：点空白处先取消选中', async () => {
  const { chart, handlers } = await mount()
  const { start, click, key, isSelected } = drawing(chart)
  start()
  key('ArrowLeft')
  key('Enter')
  expect(isSelected()).toBe(true)
  await click(400)
  expect(isSelected()).toBe(false)
  expect(handlers.onTap).not.toHaveBeenCalled()
  await wait(700)
  await click(400)
  expect(handlers.onTap).toHaveBeenCalledOnce()
})

test('换品种后，之前选中的画线不影响第一次轻点', async () => {
  const { chart, handlers } = await mount()
  const { start, click, key } = drawing(chart)
  start()
  key('ArrowLeft')
  key('Enter')
  chart.setAttribute('symbol', 'B')
  await settle()
  await click(400)
  expect(handlers.onTap).toHaveBeenCalledOnce()
})

test('在页面上移动图表或重新设置数据来源，不会解除行情中断', async () => {
  const { chart, host } = await mount()
  const status = () => host.getState().streamStatus
  stream!.onStatus('interrupted')
  const box = document.createElement('div')
  document.body.append(box)
  box.append(chart)
  await settle()
  expect(status()).toBe('interrupted')
  chart.adapter = adapter
  await settle()
  expect(status()).toBe('interrupted')
  stream!.onBar({ ...bars.at(-1)!, timestamp: bars.at(-1)!.timestamp + 86_400_000 })
  expect(status()).toBe('live')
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
