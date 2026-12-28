import { describe, expect, test } from 'vitest'
import { findRuleTableProblems, priceLimitsFor, roundToTick, selectRuleTable, tickSizeFor } from '../src'
import { FICTIONAL_TABLE as table } from './fixture'

describe('呼値', () => {
  test('边界价格属于较低区间（以下）', () => {
    expect(tickSizeFor(table, 'standard', 100)).toBe(2)
    expect(tickSizeFor(table, 'standard', 100.1)).toBe(7)
    expect(tickSizeFor(table, 'standard', 99999)).toBe(50)
  })

  test('按品种类别选择不同的表', () => {
    expect(tickSizeFor(table, 'topix500', 100)).toBe(0.1)
  })

  test('小数呼値不产生浮点误差', () => {
    expect(roundToTick(table, 'topix500', 0.3)).toBe(0.3)
    expect(roundToTick(table, 'topix500', 70.26, 'down')).toBe(70.2)
    expect(roundToTick(table, 'topix500', 70.21, 'up')).toBe(70.3)
  })

  test('已对齐的价格取整后不变', () => {
    expect(roundToTick(table, 'topix500', 70.3, 'down')).toBe(70.3)
    expect(roundToTick(table, 'topix500', 70.3, 'up')).toBe(70.3)
  })

  test.each([0, -1, NaN, Infinity])('拒绝无效价格 %s', (price) => {
    expect(() => tickSizeFor(table, 'standard', price)).toThrow(RangeError)
  })
})

describe('制限値幅', () => {
  test('边界价格属于较高区间（未満）', () => {
    expect(priceLimitsFor(table, 99)).toEqual({ upper: 110, lower: 88 })
    expect(priceLimitsFor(table, 100)).toEqual({ upper: 144, lower: 56 })
  })

  test('下限不低于 1 日元', () => {
    expect(priceLimitsFor(table, 5)).toEqual({ upper: 16, lower: 1 })
  })

  test('传入值优先于计算值', () => {
    expect(priceLimitsFor(table, 99, { upper: 200, lower: 10 })).toEqual({ upper: 200, lower: 10 })
    expect(priceLimitsFor(null, 99, { upper: 200, lower: 10 })).toEqual({ upper: 200, lower: 10 })
  })

  test('没有规则表或基準値段无效时返回 null', () => {
    expect(priceLimitsFor(null, 99)).toBeNull()
    expect(priceLimitsFor(table, 0)).toBeNull()
  })
})

describe('规则表', () => {
  test('按日期选择最近生效的表', () => {
    const newer = { ...table, effectiveFrom: '2020-06-01' }
    expect(selectRuleTable([newer, table], '2020-05-31')).toBe(table)
    expect(selectRuleTable([newer, table], '2020-06-01')).toBe(newer)
    expect(selectRuleTable([newer], '2019-01-01')).toBeNull()
  })

  test('有效表格没有问题', () => {
    expect(findRuleTableProblems(table)).toEqual([])
  })

  test('报告每一类录入错误', () => {
    const problems = findRuleTableProblems({
      effectiveFrom: '2020/01/01',
      source: { url: 'http://example.com', checkedOn: '' },
      ticks: { standard: [], topix500: [{ upTo: 100, tick: 1 }] },
      limits: [{ below: 500, limit: 1 }, { below: 100, limit: -1 }, { below: null, limit: 3 }],
    })
    expect(problems).toEqual([
      'effectiveFrom: 日期格式必须是 YYYY-MM-DD',
      'source.checkedOn: 日期格式必须是 YYYY-MM-DD',
      'source.url: 必须是 https 网址',
      'ticks.standard: 表格为空',
      'ticks.topix500: 最后一行必须没有上限',
      'limits: 价格区间必须递增',
      'limits: 数值必须大于 0',
    ])
  })
})
