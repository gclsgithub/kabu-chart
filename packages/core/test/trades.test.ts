import { describe, expect, test } from 'vitest'
import { barIndexAt, groupTrades, validateTrades, type PeriodId, type Trade } from '../src'
import { makeBar } from './helpers'

const at = (text: string): number => Date.parse(`${text}+09:00`)
const barsAt = (...times: string[]) => times.map((time) => makeBar(at(time)))
const trade = (overrides: Partial<Trade> = {}): Trade => ({
  id: 't', code: 'A', timestamp: at('2026-12-25T10:00:00'), side: 'buy', price: 100, quantity: 100, ...overrides,
})

describe('barIndexAt', () => {
  test.each<[PeriodId, string[], string, number | null]>([
    ['1m', ['2026-12-25T10:00', '2026-12-25T10:01'], '2026-12-25T10:00:59', 0],
    ['1m', ['2026-12-25T10:00', '2026-12-25T10:05'], '2026-12-25T10:03:00', null],
    ['1m', ['2026-12-25T15:29'], '2026-12-25T15:30:00', 0],
    ['1m', ['2026-12-25T11:29', '2026-12-25T12:30'], '2026-12-25T11:30:01', 0],
    ['1m', ['2026-12-25T10:00'], '2026-12-25T10:01:00', null],
    ['1m', ['2024-11-01T14:59'], '2024-11-01T15:00:00', 0],
    ['1m', ['2024-11-05T14:59'], '2024-11-05T15:00:00', null],
    ['60m', ['2026-12-25T14:30'], '2026-12-25T15:30:00', 0],
    ['1d', ['2026-12-24T00:00', '2026-12-25T00:00'], '2026-12-24T15:30:00', 0],
    ['1d', ['2026-12-23T00:00', '2026-12-25T00:00'], '2026-12-24T10:00:00', null],
    ['1w', ['2026-12-21T00:00'], '2026-12-25T15:00:00', 0],
    ['1M', ['2026-12-01T00:00'], '2026-12-31T15:00:00', 0],
    ['1M', ['2026-11-01T00:00'], '2026-12-01T09:00:00', null],
    ['1d', ['2026-12-25T00:00'], '2026-12-24T10:00:00', null],
  ])('%s %j 中的 %s → %s', (period, bars, time, expected) => {
    expect(barIndexAt(barsAt(...bars), at(time), period)).toBe(expected)
  })
})

test('同一根同方向合并，按数量加权平均', () => {
  const bars = barsAt('2026-12-24T00:00', '2026-12-25T00:00')
  const { groups, unmatched } = groupTrades([
    trade({ id: '2', timestamp: at('2026-12-25T11:00:00'), price: 130, quantity: 200 }),
    trade({ id: '1' }),
    trade({ id: '3', side: 'sell' }),
  ], bars, '1d')
  expect(unmatched).toEqual([])
  expect(groups).toHaveLength(2)
  expect(groups[0]).toMatchObject({ index: 1, side: 'buy', quantity: 300, averagePrice: 120 })
  expect(groups[0]?.trades.map(({ id }) => id)).toEqual(['1', '2'])
})

test('区分没有 K 线的成交、尚未加载的历史和尚未推送的新 K 线', () => {
  const bars = barsAt('2026-12-23T00:00', '2026-12-25T00:00')
  const halted = trade({ id: 'halted', timestamp: at('2026-12-24T10:00:00') })
  const older = trade({ id: 'older', timestamp: at('2026-01-05T10:00:00') })
  const awaited = trade({ id: 'awaited', timestamp: at('2026-12-28T10:00:00') })
  expect(groupTrades([halted, older, awaited], bars, '1d').unmatched).toEqual([halted])
})

test('逐笔说明无效成交', () => {
  const result = validateTrades([
    trade(), null as never, trade({ id: '' }), trade({ timestamp: 1.5 }), trade({ side: 'x' as never }), trade({ quantity: 0 }),
  ])
  expect(result.trades).toHaveLength(1)
  expect(result.problems).toEqual([
    '第 2 笔成交: 不是对象', '第 3 笔成交: 缺少编号或代码', '第 4 笔成交: 时间戳无效', '第 5 笔成交: 买卖方向无效', '第 6 笔成交: 价格或数量无效',
  ])
  expect(validateTrades({} as never).problems).toEqual(['成交记录不是数组'])
})
