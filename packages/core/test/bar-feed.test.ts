import { describe, expect, test, vi } from 'vitest'
import { BarFeed, type Bar, type BarPage, type BarRequest, type ChartDataAdapter, type StreamHandlers } from '../src'
import { makeBar, SYMBOL } from './helpers'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function setup(getBars: (request: BarRequest) => Promise<BarPage>, extra: Partial<ChartDataAdapter> = {}) {
  const issues = vi.fn()
  const adapter: ChartDataAdapter = { getSymbol: async () => SYMBOL, getBars, ...extra }
  return { feed: new BarFeed(adapter, issues), issues }
}

const page = (timestamps: number[], hasMore = false): BarPage => ({ bars: timestamps.map((t) => makeBar(t)), hasMore })
const times = (result: BarPage | null): number[] | undefined => result?.bars.map((bar) => bar.timestamp)

describe('BarFeed 加载', () => {
  test('首页之后自动预取更早一页，并直接使用预取结果', async () => {
    const getBars = vi.fn(async ({ before }: BarRequest) => (before === null ? page([30, 40], true) : page([10, 20])))
    const { feed } = setup(getBars)
    expect(times(await feed.open('A', '1d'))).toEqual([30, 40])
    expect(getBars).toHaveBeenCalledTimes(2)
    expect(getBars.mock.calls[1]?.[0].before).toBe(30)
    expect(times(await feed.loadOlder())).toEqual([10, 20])
    expect(getBars).toHaveBeenCalledTimes(2)
    expect(await feed.loadOlder()).toEqual({ bars: [], hasMore: false })
  })

  test('切换品种后取消旧请求，旧结果被丢弃', async () => {
    const slow = deferred<BarPage>()
    const signals: AbortSignal[] = []
    const { feed } = setup(async ({ code, signal }) => {
      signals.push(signal)
      return code === 'A' ? slow.promise : page([1])
    })
    const old = feed.open('A', '1d')
    const current = feed.open('B', '1d')
    slow.resolve(page([99]))
    expect(await old).toBeNull()
    expect(times(await current)).toEqual([1])
    expect(signals[0]?.aborted).toBe(true)
  })

  test('切换后旧请求的失败不会抛出', async () => {
    const slow = deferred<BarPage>()
    const { feed } = setup(async ({ code }) => (code === 'A' ? slow.promise : page([1])))
    const old = feed.open('A', '1d')
    await feed.open('B', '1d')
    slow.reject(new Error('旧错误'))
    expect(await old).toBeNull()
  })

  test('首次加载失败时抛出原因', async () => {
    const { feed } = setup(async () => { throw new Error('网络错误') })
    await expect(feed.open('A', '1d')).rejects.toThrow('网络错误')
  })

  test('历史加载失败后可以重试', async () => {
    let failing = true
    const { feed } = setup(async ({ before }) => {
      if (before === null) return page([30], true)
      if (failing) throw new Error('断网')
      return page([10])
    })
    await feed.open('A', '1d')
    await expect(feed.loadOlder()).rejects.toThrow('断网')
    failing = false
    expect(times(await feed.loadOlder())).toEqual([10])
  })

  test('空页声称还有数据时停止加载', async () => {
    const { feed } = setup(async () => page([], true))
    expect(await feed.open('A', '1d')).toEqual({ bars: [], hasMore: false })
  })

  test('报告被拒绝的 K 线', async () => {
    const { feed, issues } = setup(async () => ({ bars: [makeBar(1), makeBar(2, { volume: -1 })], hasMore: false }))
    expect(times(await feed.open('A', '1d'))).toEqual([1])
    expect(issues).toHaveBeenCalledWith({ code: 'invalid-bar', message: '第 2 根: 成交量无效' })
  })

  test('没有打开品种时返回 null', async () => {
    const { feed } = setup(async () => page([1]))
    expect(await feed.loadOlder()).toBeNull()
  })
})

describe('BarFeed 实时推送', () => {
  test('只转发当前会话的有效 K 线，切换后退订', async () => {
    let handlers!: StreamHandlers
    const stop = vi.fn()
    const { feed, issues } = setup(async () => page([1]), {
      subscribeBar: (_request, next) => { handlers = next; return stop },
    })
    const bars: Bar[] = []
    const statuses: string[] = []
    await feed.open('A', '1m')
    feed.subscribe((bar) => bars.push(bar), (status) => statuses.push(status))
    const first = handlers
    first.onBar(makeBar(2))
    first.onBar(makeBar(3, { high: 1 }))
    first.onStatus('interrupted')
    expect(bars.map((bar) => bar.timestamp)).toEqual([2])
    expect(statuses).toEqual(['interrupted'])
    expect(issues).toHaveBeenCalledOnce()
    await feed.open('B', '1m')
    expect(stop).toHaveBeenCalledOnce()
    first.onBar(makeBar(4))
    first.onStatus('live')
    expect(bars).toHaveLength(1)
    expect(statuses).toHaveLength(1)
  })

  test('适配器不支持推送时不报错', async () => {
    const { feed } = setup(async () => page([1]))
    await feed.open('A', '1m')
    expect(() => feed.subscribe(vi.fn(), vi.fn())).not.toThrow()
  })
})
