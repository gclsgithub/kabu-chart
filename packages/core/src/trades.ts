import { barIndexAt } from './bar-index'
import type { Bar, PeriodId } from './types'

export const TRADE_SIDES = ['buy', 'sell'] as const
export type TradeSide = (typeof TRADE_SIDES)[number]

export interface Trade {
  readonly id: string
  /** 品种代码。只显示与当前品种相同的成交。 */
  readonly code: string
  /** 成交时刻，UTC 毫秒 */
  readonly timestamp: number
  readonly side: TradeSide
  readonly price: number
  readonly quantity: number
}

export interface TradeGroup {
  readonly index: number
  readonly side: TradeSide
  readonly trades: readonly Trade[]
  readonly quantity: number
  readonly averagePrice: number
}

const isPositive = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value > 0

function tradeProblem(trade: Trade): string | null {
  if (typeof trade !== 'object' || trade === null) return '不是对象'
  if (typeof trade.id !== 'string' || !trade.id || typeof trade.code !== 'string' || !trade.code) return '缺少编号或代码'
  if (!Number.isInteger(trade.timestamp) || trade.timestamp <= 0) return '时间戳无效'
  if (!TRADE_SIDES.includes(trade.side)) return '买卖方向无效'
  if (!isPositive(trade.price) || !isPositive(trade.quantity)) return '价格或数量无效'
  return null
}

export function validateTrades(input: readonly Trade[]): { readonly trades: readonly Trade[]; readonly problems: readonly string[] } {
  if (!Array.isArray(input)) return { trades: [], problems: ['成交记录不是数组'] }
  const checked = input.map((trade: Trade, index) => ({ trade, problem: tradeProblem(trade), index }))
  return {
    trades: checked.filter(({ problem }) => problem === null).map(({ trade }) => trade),
    problems: checked.flatMap(({ problem, index }) => (problem ? [`第 ${index + 1} 笔成交: ${problem}`] : [])),
  }
}

/** 同一根 K 线、同一方向的成交合并为一组。 */
export function groupTrades(
  trades: readonly Trade[], bars: readonly Bar[], period: PeriodId,
): { readonly groups: readonly TradeGroup[]; readonly unmatched: readonly Trade[] } {
  const located = trades.map((trade) => ({ trade, index: barIndexAt(bars, trade.timestamp, period) }))
  const matched = located.filter((item): item is { trade: Trade; index: number } => item.index !== null)
  const byBar = Map.groupBy(matched, ({ trade, index }) => `${index}:${trade.side}`)
  const groups = [...byBar.values()].map((items): TradeGroup => {
    const { index, trade: { side } } = items[0]!
    const sorted = items.map(({ trade }) => trade).toSorted((a, b) => a.timestamp - b.timestamp)
    const quantity = sorted.reduce((sum, trade) => sum + trade.quantity, 0)
    return {
      index, side, trades: sorted, quantity,
      averagePrice: sorted.reduce((sum, trade) => sum + trade.price * trade.quantity, 0) / quantity,
    }
  })
  // 早于第一根的可能属于尚未加载的历史，晚于最后一根的可能在等新 K 线，都不算找不到
  const first = bars[0]?.timestamp ?? Infinity
  const last = bars.at(-1)?.timestamp ?? -Infinity
  const unmatched = located
    .filter(({ trade, index }) => index === null && trade.timestamp >= first && trade.timestamp <= last)
    .map(({ trade }) => trade)
  return { groups, unmatched }
}
