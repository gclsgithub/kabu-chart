// @vitest-environment jsdom
import type { Bar, MarginBalance, PeriodId } from '@kabu-chart/core'
import type { KLineData } from 'klinecharts'
import { expect, test, vi } from 'vitest'
import { guardCalc, guardDraw, hasFailed } from '../src/guard'
import { splitAtCross } from '../src/ichimoku-indicator'
import { MESSAGES } from '../src/i18n'
import { marginLegends, marginPoints, type MarginExtend } from '../src/margin-indicator'

const barOn = (date: string): Bar => ({ timestamp: Date.parse(`${date}T00:00:00+09:00`), open: 1, high: 1, low: 1, close: 1, volume: 1 })
const history: readonly MarginBalance[] = [
  { date: '2026-12-11', long: 1_200_000, short: 400_000 },
  { date: '2026-12-18', long: 900_000, short: 0 },
]
const extend: MarginExtend = {
  history, period: '1d', onError: () => undefined,
  labels: { long: '买残', short: '卖残', ratio: '倍率', date: '申込日', empty: '无数据', failed: '无法显示' },
  colors: { long: 'red', short: 'blue', text: 'gray' },
}
const texts = (bar: Bar, period: PeriodId = '1d') => marginLegends(history, bar as Bar & KLineData, { ...extend, period }).map(({ title, value }) => title.text + value.text)

test('计算出错时清空、上报，恢复后重新显示', () => {
  const onError = vi.fn()
  const indicator = { extendData: { onError } } as never
  const calc = guardCalc((bars: { close: number }[]) => {
    if (bars.length === 0) throw new Error('bad')
    return [1]
  })
  expect(calc([], indicator)).toEqual([])
  expect(onError).toHaveBeenCalledWith(new Error('bad'))
  expect(hasFailed(indicator)).toBe(true)
  expect(calc([barOn('2026-12-11')] as never, indicator)).toEqual([1])
  expect(hasFailed(indicator)).toBe(false)
})

test('绘制出错时上报一次，之后不再绘制', () => {
  const onError = vi.fn()
  const inner = vi.fn(() => { throw new Error('bad') })
  const params = { indicator: { extendData: { onError } } } as never
  const draw = guardDraw(inner as never)
  expect([draw(params), draw(params)]).toEqual([true, true])
  expect(inner).toHaveBeenCalledTimes(1)
  expect(onError).toHaveBeenCalledTimes(1)
})

test('信用残只出现在申込日，中间不插值', () => {
  const bars = ['2026-12-10', '2026-12-11', '2026-12-14', '2026-12-18', '2026-12-21'].map(barOn)
  expect(marginPoints(bars, history, '1d')).toEqual([{}, { long: 1_200_000, short: 400_000 }, {}, { long: 900_000, short: 0 }, {}])
})

test('月线中同月多次公布时使用最后一次', () => {
  expect(marginPoints([barOn('2026-12-01')], history.toReversed(), '1M')).toEqual([{ long: 900_000, short: 0 }])
})

test('图例显示光标当天之前最近一次数据及其申込日', () => {
  expect(texts(barOn('2026-12-17'))).toEqual(['买残 1.2M', '卖残 400K', '倍率 3.00', '申込日 2026-12-11'])
  expect(texts(barOn('2026-12-18'))).toEqual(['买残 900K', '卖残 0', '倍率 —', '申込日 2026-12-18'])
  expect(texts(barOn('2026-12-01'))).toEqual(['无数据'])
})

test('云在两线交叉处分开', () => {
  const [left, right] = [{ x: 0, a: 10, b: 20 }, { x: 10, a: 20, b: 10 }]
  const cross = { x: 5, a: 15, b: 15 }
  expect(splitAtCross(left, right)).toEqual([[left, cross], [cross, right]])
  expect(splitAtCross(left, { x: 10, a: 11, b: 12 })).toHaveLength(1)
})

test('缺失信用残的文字三种语言都有', () => {
  expect(Object.values(MESSAGES).every((messages) => messages['status.empty'] && messages['indicator.failed'])).toBe(true)
})

test('周线和月线的图例与柱使用同一次数据', () => {
  expect(texts(barOn('2026-12-14'), '1w')).toContain('申込日 2026-12-18')
  expect(texts(barOn('2026-12-07'), '1w')).toContain('申込日 2026-12-11')
  expect(texts(barOn('2026-12-01'), '1M')).toContain('申込日 2026-12-18')
})
