import type { Bar, SymbolMeta } from '../src'

export const makeBar = (timestamp: number, overrides: Partial<Bar> = {}): Bar => ({
  timestamp, open: 100, high: 110, low: 90, close: 105, volume: 1000, ...overrides,
})

export const SYMBOL: SymbolMeta = {
  code: 'DEMO1', name: '测试', market: 'DEMO', tickClass: 'standard', pricePrecision: 0, basePrice: 100, adjusted: true,
}
