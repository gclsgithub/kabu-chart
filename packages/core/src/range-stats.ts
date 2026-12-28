import type { Bar } from './types'

export interface RangeStats {
  readonly from: number
  readonly to: number
  readonly count: number
  readonly high: number
  readonly low: number
  /** 相对区间前一根收盘价；区间从第一根开始时，相对第一根开盘价 */
  readonly change: number
  readonly changeRate: number
  readonly amplitude: number
  readonly volume: number
}

/** 两端都包含，顺序不限，超出范围的端点收回到边界。 */
export function rangeStats(bars: readonly Bar[], start: number, end: number): RangeStats | null {
  const clamp = (index: number): number => Math.min(bars.length - 1, Math.max(0, index))
  const from = clamp(Math.min(start, end))
  const to = clamp(Math.max(start, end))
  const selected = bars.slice(from, to + 1)
  const first = selected[0]
  const last = selected.at(-1)
  if (!first || !last) return null
  const base = bars[from - 1]?.close ?? first.open
  const high = selected.reduce((max, bar) => Math.max(max, bar.high), -Infinity)
  const low = selected.reduce((min, bar) => Math.min(min, bar.low), Infinity)
  return {
    from: first.timestamp, to: last.timestamp, count: selected.length, high, low,
    change: last.close - base,
    changeRate: (last.close - base) / base,
    amplitude: (high - low) / base,
    volume: selected.reduce((sum, bar) => sum + bar.volume, 0),
  }
}
