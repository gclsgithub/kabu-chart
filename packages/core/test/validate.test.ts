import { describe, expect, test } from 'vitest'
import { findFloatSharesProblem, findSymbolProblem, validateBars, type Bar, type SymbolMeta } from '../src'
import { makeBar, SYMBOL } from './helpers'

describe('validateBars', () => {
  test.each<[string, Partial<Bar>]>([
    ['时间戳无效', { timestamp: 1.5 }],
    ['价格无效', { open: NaN }],
    ['价格无效', { low: 0 }],
    ['最高价低于其他价格', { high: 101 }],
    ['最低价高于其他价格', { low: 103 }],
    ['成交量无效', { volume: -1 }],
  ])('拒绝并说明：%s', (reason, overrides) => {
    const result = validateBars([makeBar(1), makeBar(2, overrides), makeBar(3)])
    expect(result.bars.map((bar) => bar.timestamp)).toEqual([1, 3])
    expect(result.problems).toEqual([`第 2 根: ${reason}`])
  })

  test('拒绝重复、倒序和超出范围的时间', () => {
    const result = validateBars([makeBar(5), makeBar(5), makeBar(4), makeBar(9)], 9)
    expect(result.bars.map((bar) => bar.timestamp)).toEqual([5])
    expect(result.problems).toEqual(['第 2 根: 时间没有递增', '第 3 根: 时间没有递增', '第 4 根: 时间超出请求范围'])
  })

  test('处理完全错误的输入', () => {
    expect(validateBars(null as never).problems).toEqual(['K 线数据不是数组'])
    expect(validateBars([null as never]).problems).toEqual(['第 1 根: 不是对象'])
  })
})

describe('findSymbolProblem', () => {
  test('有效品种返回 null', () => {
    expect(findSymbolProblem(SYMBOL)).toBeNull()
  })

  test.each<[string, Partial<SymbolMeta>]>([
    ['缺少代码或名称', { name: '' }],
    ['呼値类别无效', { tickClass: 'x' as never }],
    ['价格小数位无效', { pricePrecision: -1 }],
    ['价格小数位无效', { pricePrecision: 101 }],
    ['基準値段无效', { basePrice: 0 }],
    ['没有声明是否已复权', { adjusted: undefined as never }],
    ['涨跌停价格无效', { priceLimits: { upper: 1, lower: 2 } }],
  ])('%s', (problem, overrides) => {
    expect(findSymbolProblem({ ...SYMBOL, ...overrides })).toBe(problem)
  })

  test('拒绝空值', () => {
    expect(findSymbolProblem(null as never)).toBe('品种信息不是对象')
  })
})

describe('findFloatSharesProblem', () => {
  test('有效或空的历史返回 null', () => {
    expect(findFloatSharesProblem([])).toBeNull()
    expect(findFloatSharesProblem([{ effectiveFrom: '2026-01-01', shares: 100 }])).toBeNull()
  })

  test.each([
    ['流通股数不是数组', {}],
    ['第 1 条流通股数无效', [null]],
    ['第 1 条流通股数无效', [{ effectiveFrom: '2026/1/1', shares: 100 }]],
    ['第 1 条流通股数无效', [{ effectiveFrom: '2026-01-01', shares: 0 }]],
  ])('%s: %j', (problem, input) => {
    expect(findFloatSharesProblem(input as never)).toBe(problem)
  })
})
