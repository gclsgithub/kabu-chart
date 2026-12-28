import { tokyoDate } from '@kabu-chart/rules-jp'
import type { Bar, FloatShares } from './types'

export const MA_PERIODS = [5, 10, 20, 60] as const

export interface BarInfo extends Bar {
  /** 以下各项在缺少前一根 K 线或流通股数时为 null */
  readonly change: number | null
  readonly changeRate: number | null
  readonly amplitude: number | null
  readonly turnoverRate: number | null
  readonly averages: readonly { readonly period: number; readonly value: number | null }[]
}

/** 该日期有效的流通股数；没有时为 null */
export function floatSharesAt(history: readonly FloatShares[], date: string): number | null {
  const latest = history
    .filter((item) => item.effectiveFrom <= date && item.shares > 0)
    .reduce<FloatShares | null>((best, item) => (!best || item.effectiveFrom > best.effectiveFrom ? item : best), null)
  return latest?.shares ?? null
}

function averageAt(bars: readonly Bar[], index: number, period: number): number | null {
  if (index + 1 < period) return null
  return bars.slice(index + 1 - period, index + 1).reduce((sum, bar) => sum + bar.close, 0) / period
}

export function barInfoAt(
  bars: readonly Bar[],
  index: number,
  floatShares: readonly FloatShares[] = [],
): BarInfo | null {
  const bar = bars[index]
  if (!bar) return null
  const previousClose = bars[index - 1]?.close ?? null
  const change = previousClose === null ? null : bar.close - previousClose
  const shares = floatSharesAt(floatShares, tokyoDate(bar.timestamp))
  return {
    timestamp: bar.timestamp, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume,
    change,
    changeRate: change === null || previousClose === null ? null : change / previousClose,
    amplitude: previousClose === null ? null : (bar.high - bar.low) / previousClose,
    turnoverRate: shares === null ? null : bar.volume / shares,
    averages: MA_PERIODS.map((period) => ({ period, value: averageAt(bars, index, period) })),
  }
}
