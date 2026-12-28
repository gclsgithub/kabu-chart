import { expect, test } from 'vitest'
import { ichimoku, isIchimokuParams } from '../src'
import { makeBar } from './helpers'

const bars = Array.from({ length: 10 }, (_, i) => makeBar(i + 1, { open: 100 + i, high: 110 + i, low: 90 + i, close: 100 + i }))

test('各线数值与手工计算一致', () => {
  // 期数 2、3、4，移动 2 根
  const result = ichimoku(bars, [2, 3, 4])
  expect(result).toHaveLength(12)
  expect(result[5]).toEqual({
    tenkan: (115 + 94) / 2,
    kijun: (115 + 93) / 2,
    senkouA: ((113 + 92) / 2 + (113 + 91) / 2) / 2,
    senkouB: (113 + 90) / 2,
    chikou: 107,
  })
})

test('期数不足时为空，未来部分只有云', () => {
  const result = ichimoku(bars, [2, 3, 4])
  expect(result[0]).toEqual({ tenkan: null, kijun: null, senkouA: null, senkouB: null, chikou: 102 })
  expect(result[11]).toEqual({
    tenkan: null, kijun: null, senkouA: ((119 + 98) / 2 + (119 + 97) / 2) / 2, senkouB: (119 + 96) / 2, chikou: null,
  })
})

test('默认参数的云超出最后一根 25 根', () => {
  const many = Array.from({ length: 100 }, (_, i) => makeBar(i + 1))
  const result = ichimoku(many)
  expect(result).toHaveLength(125)
  expect(result[76]?.senkouB).not.toBeNull()
  expect(result[75]?.senkouB).toBeNull()
})

test('空数据返回空数组', () => {
  expect(ichimoku([])).toEqual([])
})

test.each([[[9, 26, 52], true], [[0, 26, 52], false], [[9, 26], false], [[9, 26.5, 52], false], [[9, 26, 201], false], ['9', false]])(
  '参数 %j 是否有效：%s', (value, expected) => { expect(isIchimokuParams(value)).toBe(expected) })
