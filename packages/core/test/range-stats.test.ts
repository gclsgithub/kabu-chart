import { expect, test } from 'vitest'
import { rangeStats } from '../src'
import { makeBar } from './helpers'

const bars = [
  makeBar(1, { open: 80, close: 100, high: 105, low: 75, volume: 1 }),
  makeBar(2, { open: 100, close: 110, high: 120, low: 95, volume: 10 }),
  makeBar(3, { open: 110, close: 90, high: 115, low: 85, volume: 100 }),
]

test('涨跌以区间前一根收盘价为基准', () => {
  expect(rangeStats(bars, 1, 2)).toEqual({
    from: 2, to: 3, count: 2, high: 120, low: 85, change: -10, changeRate: -0.1, amplitude: 0.35, volume: 110,
  })
})

test('从第一根开始时以开盘价为基准', () => {
  expect(rangeStats(bars, 0, 0)).toMatchObject({ count: 1, change: 20, changeRate: 0.25 })
})

test('端点顺序不影响结果，越界时收回', () => {
  expect(rangeStats(bars, 2, 1)).toEqual(rangeStats(bars, 1, 2))
  expect(rangeStats(bars, 1, 99)).toEqual(rangeStats(bars, 1, 2))
  expect(rangeStats([], 0, 1)).toBeNull()
})
