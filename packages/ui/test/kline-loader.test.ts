import type { Bar, BarFeed, BarPage } from '@kabu-chart/core'
import type { DataLoaderGetBarsParams } from 'klinecharts'
import { expect, test, vi } from 'vitest'
import { createKLineLoader } from '../src/kline-loader'

const bar: Bar = { timestamp: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 }
const page: BarPage = { bars: [bar], hasMore: true }

function setup(feed: Partial<BarFeed>) {
  const events = {
    onLoading: vi.fn(), onLoaded: vi.fn(), onLoadFailed: vi.fn(), onHistoryFailed: vi.fn(),
    onHistoryLoaded: vi.fn(), onBar: vi.fn(), onStatus: vi.fn(),
  }
  const loader = createKLineLoader(feed as BarFeed, () => '1d', events)
  const callback = vi.fn()
  const request = (type: DataLoaderGetBarsParams['type']): DataLoaderGetBarsParams => ({
    type, callback, timestamp: null, period: { type: 'day', span: 1 },
    symbol: { ticker: 'A', pricePrecision: 0, volumePrecision: 0 },
  })
  return { loader, events, callback, request }
}

test('首页成功后回调并标明还有更早数据', async () => {
  const open = vi.fn(async () => page)
  const { loader, events, callback, request } = setup({ open })
  await loader.getBars(request('init'))
  expect(open).toHaveBeenCalledWith('A', '1d')
  expect(callback).toHaveBeenCalledWith([bar], { forward: true, backward: false })
  expect(events.onLoaded).toHaveBeenCalledWith(false)
})

test('过期结果不回调', async () => {
  const { loader, events, callback, request } = setup({ open: async () => null, loadOlder: async () => null })
  await loader.getBars(request('init'))
  await loader.getBars(request('forward'))
  expect(callback).not.toHaveBeenCalled()
  expect(events.onLoaded).not.toHaveBeenCalled()
})

test('首次失败不回调，重试成功后回调', async () => {
  const open = vi.fn<() => Promise<BarPage>>().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(page)
  const { loader, events, callback, request } = setup({ open })
  await loader.getBars(request('init'))
  expect(callback).not.toHaveBeenCalled()
  events.onLoadFailed.mock.calls[0]?.[1]()
  await vi.waitFor(() => expect(callback).toHaveBeenCalledOnce())
})

test('历史失败不回调，重试成功后回调', async () => {
  const loadOlder = vi.fn<() => Promise<BarPage>>().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(page)
  const { loader, events, callback, request } = setup({ loadOlder })
  await loader.getBars(request('forward'))
  expect(callback).not.toHaveBeenCalled()
  events.onHistoryFailed.mock.calls[0]?.[1]()
  await vi.waitFor(() => expect(events.onHistoryLoaded).toHaveBeenCalledOnce())
  expect(callback).toHaveBeenCalledOnce()
})

test('不请求更新的一侧，实时数据交给推送', async () => {
  const subscribe = vi.fn((onBar: (value: Bar) => void) => onBar(bar))
  const unsubscribe = vi.fn()
  const { loader, events, callback, request } = setup({ subscribe, unsubscribe })
  await loader.getBars(request('backward'))
  expect(callback).toHaveBeenCalledWith([], false)
  const { symbol, period } = request('init')
  loader.subscribeBar?.({ symbol, period, callback })
  expect(callback).toHaveBeenLastCalledWith(bar)
  expect(events.onBar).toHaveBeenCalledWith(bar)
  loader.unsubscribeBar?.({ symbol, period })
  expect(unsubscribe).toHaveBeenCalledOnce()
})
