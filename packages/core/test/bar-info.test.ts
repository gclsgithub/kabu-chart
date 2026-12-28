import { expect, test } from 'vitest'
import { barInfoAt } from '../src'
import { makeBar } from './helpers'

const DAY = 86_400_000
const start = Date.parse('2026-12-01T00:00:00+09:00')
const bars = Array.from({ length: 6 }, (_, i) =>
  makeBar(start + i * DAY, { open: 100, close: 100 + i, high: 120, low: 90, volume: 500 }))

test('计算涨跌、振幅和均线', () => {
  const info = barInfoAt(bars, 5)
  expect(info?.change).toBe(1)
  expect(info?.changeRate).toBeCloseTo(1 / 104)
  expect(info?.amplitude).toBeCloseTo(30 / 104)
  expect(info?.averages).toEqual([
    { period: 5, value: 103 }, { period: 10, value: null }, { period: 20, value: null }, { period: 60, value: null },
  ])
})

test('第一根 K 线没有涨跌数据', () => {
  expect(barInfoAt(bars, 0)).toMatchObject({ change: null, changeRate: null, amplitude: null })
})

test('换手率使用当日有效的流通股数', () => {
  const shares = [
    { effectiveFrom: '2026-12-03', shares: 1000 },
    { effectiveFrom: '2026-12-01', shares: 5000 },
  ]
  expect(barInfoAt(bars, 1, shares)?.turnoverRate).toBe(0.1)
  expect(barInfoAt(bars, 2, shares)?.turnoverRate).toBe(0.5)
  expect(barInfoAt(bars, 2)?.turnoverRate).toBeNull()
})

test('索引超出范围时返回 null', () => {
  expect(barInfoAt(bars, 6)).toBeNull()
  expect(barInfoAt(bars, -1)).toBeNull()
})
