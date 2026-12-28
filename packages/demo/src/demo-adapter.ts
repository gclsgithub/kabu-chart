import type { Bar, ChartDataAdapter, PeriodId, StreamHandlers, SymbolMeta } from '@kabu-chart/core'
import { createSyntheticBars } from './synthetic'

const SYMBOLS: Record<string, { readonly name: string; readonly seed: number; readonly close: number }> = {
  DEMO1: { name: 'サンプル電機', seed: 11, close: 2480 },
  DEMO2: { name: 'サンプル食品', seed: 29, close: 815 },
}
const FLOAT_SHARES = 80_000_000
const DEMO_LIMIT_RATE = 0.03
const TICK_INTERVAL_MS = 1000

export interface DemoOptions {
  readonly delayMs: number
  /** 前几次对应请求会失败，用来演示重试 */
  readonly failFirst: number
  readonly failHistory: number
  readonly isLive: boolean
  /** 压力测试：忽略分页，一次返回全部 K 线 */
  readonly isBenchmark: boolean
}

export interface DemoAdapter extends ChartDataAdapter {
  interrupt(): void
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason) }, { once: true })
  })
}

export function createDemoAdapter(options: DemoOptions): DemoAdapter {
  const cache = new Map<string, Record<PeriodId, readonly Bar[]>>()
  const streams = new Set<StreamHandlers>()
  let firstFailures = options.failFirst
  let historyFailures = options.failHistory

  const find = (code: string) => {
    const symbol = SYMBOLS[code]
    if (!symbol) throw new Error(`没有这个演示品种: ${code}`)
    return symbol
  }
  const barsOf = (code: string, period: PeriodId): readonly Bar[] => {
    const { seed, close } = find(code)
    const all = cache.get(code) ?? createSyntheticBars(seed, close)
    cache.set(code, all)
    return all[period]
  }

  return {
    async getSymbol(code, signal): Promise<SymbolMeta> {
      await wait(options.delayMs, signal)
      const { name } = find(code)
      const basePrice = barsOf(code, '1d').at(-2)!.close
      return {
        code, name, market: 'DEMO', tickClass: 'standard', pricePrecision: 0, basePrice, adjusted: true,
        // 虚构幅度，不是东证规则
        priceLimits: {
          upper: Math.round(basePrice * (1 + DEMO_LIMIT_RATE)), lower: Math.round(basePrice * (1 - DEMO_LIMIT_RATE)),
        },
      }
    },

    async getBars({ code, period, before, limit, signal }) {
      await wait(options.delayMs, signal)
      if (before === null && firstFailures > 0) {
        firstFailures -= 1
        throw new Error('演示：首次加载失败')
      }
      if (before !== null && historyFailures > 0) {
        historyFailures -= 1
        throw new Error('演示：历史加载失败')
      }
      const available = barsOf(code, period).filter((bar) => before === null || bar.timestamp < before)
      if (options.isBenchmark) return { bars: available, hasMore: false }
      return { bars: available.slice(-limit), hasMore: available.length > limit }
    },

    async getFloatShares(_code, signal) {
      await wait(options.delayMs, signal)
      return [{ effectiveFrom: '2000-01-01', shares: FLOAT_SHARES }]
    },

    subscribeBar({ code, period }, handlers) {
      streams.add(handlers)
      let bar = barsOf(code, period).at(-1)!
      const timer = options.isLive
        ? setInterval(() => {
            const close = Math.max(1, bar.close + Math.round((Math.random() - 0.5) * 6))
            bar = { ...bar, close, high: Math.max(bar.high, close), low: Math.min(bar.low, close), volume: bar.volume + 100 }
            handlers.onBar(bar)
          }, TICK_INTERVAL_MS)
        : undefined
      return () => {
        clearInterval(timer)
        streams.delete(handlers)
      }
    },

    interrupt() {
      for (const handlers of streams) handlers.onStatus('interrupted')
    },
  }
}
