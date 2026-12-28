// @vitest-environment jsdom
import { DEFAULT_PREFERENCES, type Bar, type ChartIssue, type Preferences, type Trade } from '@kabu-chart/core'
import { beforeEach, expect, test, vi } from 'vitest'
import { Analysis } from '../src/analysis'
import { MESSAGES } from '../src/i18n'
import type { OverlayLayer } from '../src/overlay-layer'
import { paletteFor } from '../src/theme'

const START = Date.parse('2026-12-21T00:00:00+09:00')
const DAY = 86_400_000
const bars: readonly Bar[] = [0, 1, 2].map((i) => ({
  timestamp: START + i * DAY, open: 100, high: 120 + i, low: 90, close: 100 + i, volume: 10,
}))
const line = { tool: 'segment', points: [{ timestamp: START, value: 1 }, { timestamp: START + DAY, value: 2 }] } as const
const trade = (id: string, day: number, side: Trade['side'] = 'buy'): Trade =>
  ({ id, code: 'A', timestamp: START + day * DAY + 1, side, price: 100, quantity: 100 })

function setup(visibleBars: readonly Bar[] = bars) {
  const overlays = {
    startDrawing: vi.fn(), startRange: vi.fn(), pickPoint: vi.fn(), cancel: vi.fn(), clearRange: vi.fn(),
    setDrawings: vi.fn(), syncDrawings: vi.fn(), removeDrawing: vi.fn(), setTrades: vi.fn(),
  }
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  const issues: ChartIssue[] = []
  const focusChart = vi.fn()
  const state = { bars: visibleBars, preferences: DEFAULT_PREFERENCES }
  const analysis = new Analysis({
    context: () => ({
      overlays: overlays as unknown as OverlayLayer, bars: state.bars, preferences: state.preferences, messages: MESSAGES.zh,
      palette: paletteFor('red-blue', 'light'), storage, menuItems: [],
      symbol: { code: 'A', name: 'A', market: 'M', tickClass: 'standard', pricePrecision: 0, basePrice: 100, adjusted: true },
    }),
    update: (change: Partial<Preferences>) => { state.preferences = { ...state.preferences, ...change } },
    toggleColor: vi.fn(), toggleTheme: vi.fn(), focusChart, emitIssue: (issue) => issues.push(issue),
  })
  document.body.replaceChildren(analysis.toolsButton, analysis.menuNode, analysis.detailBox)
  analysis.render()
  const menu = (key: string) => analysis.menuNode.querySelector<HTMLButtonElement>(`[data-key="${key}"]`)!
  const cells = () => [...analysis.detailBox.querySelectorAll('dd')].map((node) => node.textContent)
  return { analysis, overlays, values, issues, state, menu, cells, focusChart }
}

beforeEach(() => document.body.replaceChildren())

test('区间统计显示全部项目，关闭时清除区间', () => {
  const { analysis, overlays, menu, cells } = setup()
  menu('range').click()
  expect(analysis.detailBox.textContent).toContain('请选择起点和终点')
  expect(overlays.startRange).toHaveBeenCalledTimes(1)
  analysis.overlayEvents.onRange({ start: START + 2 * DAY, end: START + DAY })
  expect(cells()).toEqual(['2026-12-22 – 2026-12-23', '+2 (+2.00%)', '122', '90', '32.00%', '20', '2'])
  overlays.clearRange.mockClear()
  analysis.detailBox.querySelector<HTMLButtonElement>('[aria-label="关闭"]')!.click()
  expect(overlays.clearRange).toHaveBeenCalled()
  expect(analysis.detailBox.hidden).toBe(true)
})

test('最后一根变化时更新区间统计', () => {
  const { analysis, state, cells } = setup()
  analysis.overlayEvents.onRange({ start: START, end: START + 2 * DAY })
  state.bars = [...bars.slice(0, 2), { ...bars[2]!, high: 150, close: 150 }]
  analysis.onBar()
  expect(cells()[2]).toBe('150')
})

test('推送时只在新增 K 线或最后一根有成交时重画标记', () => {
  const { analysis, overlays, state } = setup()
  analysis.trades = [trade('1', 0)]
  overlays.setTrades.mockClear()
  analysis.onBar()
  expect(overlays.setTrades).not.toHaveBeenCalled()
  state.bars = [...bars, { ...bars[2]!, timestamp: START + 3 * DAY }]
  analysis.onBar()
  expect(overlays.setTrades).toHaveBeenCalledTimes(1)
  analysis.trades = [trade('1', 3)]
  overlays.setTrades.mockClear()
  analysis.onBar()
  expect(overlays.setTrades).toHaveBeenCalledTimes(1)
})

test('标记文字包含方向和笔数，点开看每一笔', () => {
  const { analysis, overlays, cells } = setup()
  analysis.trades = [trade('1', 1), trade('2', 1), trade('3', 2, 'sell')]
  const [groups, markOf] = overlays.setTrades.mock.lastCall!
  expect(groups.map((group: never) => markOf(group).text)).toEqual(['买2', '卖'])
  analysis.overlayEvents.onTrade(groups[0])
  expect(analysis.detailBox.textContent).toContain('买 200 @ 100.0')
  expect(cells()).toEqual(['100 @ 100', '100 @ 100'])
  expect(analysis.handleKey('Escape')).toBe(true)
  expect(analysis.detailBox.hidden).toBe(true)
  expect(analysis.handleKey('Escape')).toBe(false)
})

test('画线完成后保存；选中后用 Delete 删除', () => {
  const { analysis, overlays, values, menu } = setup()
  expect(menu('clear').disabled).toBe(true)
  menu('segment').click()
  expect(overlays.startDrawing).toHaveBeenCalledWith('segment')
  analysis.overlayEvents.onDrawingsChange([line])
  expect(analysis.detailBox.hidden).toBe(true)
  expect(JSON.parse(values.get('kabu-chart:drawings:A')!)).toEqual([line])
  analysis.overlayEvents.onSelect('id-1')
  expect(analysis.detailBox.textContent).toContain('已选中画线')
  expect(analysis.handleKey('Delete')).toBe(true)
  expect(overlays.removeDrawing).toHaveBeenCalledWith('id-1')
  analysis.overlayEvents.onSelect(null)
  expect(analysis.detailBox.hidden).toBe(true)
  expect(analysis.handleKey('Delete')).toBe(false)
})

test('全部删除需要确认，关闭菜单后重新确认', () => {
  const { analysis, overlays, menu } = setup()
  analysis.overlayEvents.onDrawingsChange([line])
  overlays.setDrawings.mockClear()
  menu('clear').click()
  expect(menu('clear').textContent).toBe('再按一次确认删除')
  analysis.toggleMenu(false)
  analysis.toggleMenu(true)
  expect(menu('clear').textContent).toBe('删除全部画线')
  menu('clear').click()
  expect(overlays.setDrawings).not.toHaveBeenCalled()
  menu('clear').click()
  expect(overlays.setDrawings).toHaveBeenCalledWith([])
  expect(menu('clear').disabled).toBe(true)
})

test('菜单打开时 Esc 关闭菜单，焦点回到工具按钮', () => {
  const { analysis } = setup()
  analysis.toolsButton.click()
  expect(analysis.menuNode.hidden).toBe(false)
  expect(analysis.handleKey('Escape')).toBe(true)
  expect(analysis.menuNode.hidden).toBe(true)
  expect(document.activeElement).toBe(analysis.toolsButton)
})

test('没有 K 线时不开始操作，也不上报找不到的成交', () => {
  const { analysis, overlays, issues, menu } = setup([])
  menu('segment').click()
  analysis.trades = [trade('1', 0)]
  expect(overlays.startDrawing).not.toHaveBeenCalled()
  expect(issues).toEqual([])
})

test('选中区间时推送行情，不替换正在看的其他面板；关闭后回到区间', () => {
  const { analysis, cells } = setup()
  analysis.overlayEvents.onRange({ start: START, end: START + DAY })
  analysis.overlayEvents.onSelect('id-1')
  analysis.onBar()
  analysis.render()
  expect(analysis.detailBox.textContent).toContain('已选中画线')
  analysis.handleKey('Escape')
  expect(cells()).toHaveLength(7)
  analysis.handleKey('Escape')
  expect(analysis.detailBox.hidden).toBe(true)
})

test('推送行情时面板原地更新，键盘焦点不丢', () => {
  const { analysis, state, cells, focusChart } = setup()
  analysis.overlayEvents.onRange({ start: START, end: START + 2 * DAY })
  const close = analysis.detailBox.querySelector<HTMLButtonElement>('[aria-label="关闭"]')!
  close.focus()
  state.bars = [...bars.slice(0, 2), { ...bars[2]!, high: 150, close: 90 }]
  analysis.onBar()
  expect(cells()[2]).toBe('150')
  expect(analysis.detailBox.querySelector('dd[data-direction]')?.getAttribute('data-direction')).toBe('down')
  expect(document.activeElement).toBe(close)
  close.click()
  expect(focusChart).toHaveBeenCalled()
})
