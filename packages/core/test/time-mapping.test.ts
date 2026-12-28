import { expect, test, vi } from 'vitest'
import { barEnd, barIndexForSpan, loadDailyBars, type ChartDataAdapter } from '../src'
import { makeBar } from './helpers'

const at = (text: string): number => Date.parse(`${text}+09:00`)
const barsAt = (...times: string[]) => times.map((time) => makeBar(at(time)))

test.each([
  ['1d', '2026-12-25T00:00', '2026-12-26T00:00'],
  ['1w', '2026-12-21T00:00', '2026-12-28T00:00'],
  ['1M', '2026-12-01T00:00', '2027-01-01T00:00'],
  ['60m', '2026-12-25T09:00', '2026-12-25T10:00'],
] as const)('%s K 线的结束时刻', (period, start, end) => {
  expect(barEnd(at(start), period)).toBe(at(end))
})

test('日线光标对应周线中包含它的一根，对应分钟线中当天最后一根', () => {
  const day = { start: at('2026-12-24T00:00'), end: at('2026-12-25T00:00') }
  expect(barIndexForSpan(barsAt('2026-12-14T00:00', '2026-12-21T00:00'), day, '1w')).toBe(1)
  expect(barIndexForSpan(barsAt('2026-12-23T15:29', '2026-12-24T09:00', '2026-12-24T15:29', '2026-12-25T09:00'), day, '1m')).toBe(2)
})

test('没有对应 K 线时返回 null', () => {
  const day = { start: at('2026-12-24T00:00'), end: at('2026-12-25T00:00') }
  expect(barIndexForSpan(barsAt('2026-12-25T00:00'), day, '1d')).toBeNull()
  expect(barIndexForSpan(barsAt('2026-12-22T00:00'), day, '1d')).toBeNull()
  expect(barIndexForSpan([], day, '1d')).toBeNull()
})

function pagedAdapter(count: number, pageSize: number) {
  const all = Array.from({ length: count }, (_, i) => makeBar((i + 1) * 86_400_000))
  const getBars = vi.fn<ChartDataAdapter['getBars']>(async ({ before, limit }) => {
    const older = all.filter((bar) => before === null || bar.timestamp < before)
    const size = Math.min(limit, pageSize)
    return { bars: older.slice(-size), hasMore: older.length > size }
  })
  return { all, adapter: { getSymbol: vi.fn(), getBars } as unknown as ChartDataAdapter, getBars }
}

test('分页取日线，按时间升序，不超过上限', async () => {
  const { all, adapter } = pagedAdapter(25, 10)
  expect(await loadDailyBars(adapter, 'A', 100, new AbortController().signal)).toEqual(all)
  expect(await loadDailyBars(adapter, 'A', 12, new AbortController().signal)).toEqual(all.slice(-12))
})

test('空页即使声称有更多也停止，并上报无效 K 线', async () => {
  const problems = vi.fn()
  const bars = [makeBar(1000), makeBar(2000, { high: 1 })]
  const adapter = { getBars: async ({ before }: { before: number | null }) => ({ bars: before === null ? bars : [], hasMore: true }) }
  expect(await loadDailyBars(adapter as unknown as ChartDataAdapter, 'A', 10, new AbortController().signal, problems)).toEqual([bars[0]])
  expect(problems).toHaveBeenCalledTimes(1)
})

test('取消后抛出错误，不返回半份数据', async () => {
  const { adapter } = pagedAdapter(5, 10)
  const controller = new AbortController()
  const pending = loadDailyBars(adapter, 'A', 10, controller.signal)
  controller.abort()
  await expect(pending).rejects.toThrow()
})
