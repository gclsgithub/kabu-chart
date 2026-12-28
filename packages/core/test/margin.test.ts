import { expect, test } from 'vitest'
import { findMarginProblem, marginAt, marginRatio, marginTimestamp } from '../src'

const history = [
  { date: '2026-12-18', long: 300, short: 100 },
  { date: '2026-12-11', long: 200, short: 0 },
]

test('取当天或之前最近一次，不插值', () => {
  expect(marginAt(history, '2026-12-17')).toBe(history[1])
  expect(marginAt(history, '2026-12-18')).toBe(history[0])
  expect(marginAt(history, '2026-12-10')).toBeNull()
})

test('卖残为零时没有倍率', () => {
  expect(history.map(marginRatio)).toEqual([3, null])
})

test('申込日按东京时间 0 点', () => {
  expect(marginTimestamp(history[0]!)).toBe(Date.parse('2026-12-17T15:00:00Z'))
})

test.each([
  ['信用残不是数组', {}],
  ['第 1 条信用残无效', [null]],
  ['第 1 条信用残无效', [{ date: '2026/12/18', long: 1, short: 1 }]],
  ['第 1 条信用残无效', [{ date: '2026-13-01', long: 1, short: 1 }]],
  ['第 2 条信用残无效', [history[0], { date: '2026-12-18', long: -1, short: 1 }]],
])('%s: %j', (problem, input) => {
  expect(findMarginProblem(input as never)).toBe(problem)
})

test('有效或空的历史返回 null', () => {
  expect([findMarginProblem(history), findMarginProblem([])]).toEqual([null, null])
})
