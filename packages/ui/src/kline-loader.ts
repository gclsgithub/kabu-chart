import type { Bar, BarFeed, BarPage, PeriodId, StreamStatus } from '@kabu-chart/core'
import type { DataLoader, DataLoaderGetBarsParams, KLineData } from 'klinecharts'

export interface LoaderEvents {
  readonly onLoading: () => void
  readonly onLoaded: (isEmpty: boolean) => void
  readonly onLoadFailed: (error: unknown, retry: () => void) => void
  readonly onHistoryFailed: (error: unknown, retry: () => void) => void
  readonly onHistoryLoaded: () => void
  readonly onBar: (bar: Bar) => void
  readonly onStatus: (status: StreamStatus) => void
}

const toChartBars = (page: BarPage): KLineData[] => page.bars.map((bar) => ({ ...bar }))

/**
 * 把 BarFeed 接到 KLineChart。
 * KLineChart 的 'forward' 指更早的数据。加载失败时不能调用 callback，
 * 否则它会认为没有更多历史；保留 params，重试成功后再回调。
 * periodFor 在 ticker 不是当前品种时返回 null，此时不加载：KLineChart 切换周期会重新请求旧品种。
 */
export function createKLineLoader(feed: BarFeed, periodFor: (ticker: string) => PeriodId | null, events: LoaderEvents): DataLoader {
  const loadFirst = async (params: DataLoaderGetBarsParams): Promise<void> => {
    const { ticker } = params.symbol
    const period = periodFor(ticker)
    if (!period) return
    events.onLoading()
    try {
      const page = await feed.open(ticker, period)
      if (!page) return
      params.callback(toChartBars(page), { forward: page.hasMore, backward: false })
      events.onLoaded(page.bars.length === 0)
    } catch (error) {
      events.onLoadFailed(error, () => void loadFirst(params))
    }
  }

  const loadOlder = async (params: DataLoaderGetBarsParams): Promise<void> => {
    try {
      const page = await feed.loadOlder()
      if (!page) return
      params.callback(toChartBars(page), { forward: page.hasMore, backward: false })
      events.onHistoryLoaded()
    } catch (error) {
      events.onHistoryFailed(error, () => void loadOlder(params))
    }
  }

  return {
    getBars: (params) => {
      if (params.type === 'init') return loadFirst(params)
      if (params.type === 'forward') return loadOlder(params)
      params.callback([], false)
    },
    subscribeBar: ({ callback }) => {
      feed.subscribe((bar) => {
        callback({ ...bar })
        events.onBar(bar)
      }, events.onStatus)
    },
    unsubscribeBar: () => feed.unsubscribe(),
  }
}
