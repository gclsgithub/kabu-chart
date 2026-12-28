import { tokyoDate } from '@kabu-chart/rules-jp'
import type { Bar, PeriodId } from './types'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const INTRADAY_SPANS: Partial<Record<PeriodId, number>> = {
  timeline: MINUTE, '1m': MINUTE, '5m': 5 * MINUTE, '15m': 15 * MINUTE, '60m': 60 * MINUTE,
}
/** 前场和后场的收盘成交落在时段结束的那一分钟，归入最后一根 K 线 */
const CLOSING_TIMES = ['11:30', '15:30']
const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit' })

/** 开始时刻不晚于 timestamp 的最后一根 K 线；没有时返回 -1。 */
export function lastIndexAtOrBefore(bars: readonly Bar[], timestamp: number): number {
  let low = 0
  let high = bars.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (bars[middle]!.timestamp <= timestamp) low = middle + 1
    else high = middle
  }
  return low - 1
}

function covers(start: number, timestamp: number, period: PeriodId): boolean {
  const span = INTRADAY_SPANS[period]
  if (span !== undefined) {
    const elapsed = timestamp - start
    return elapsed < span || (elapsed < span + MINUTE && CLOSING_TIMES.includes(clock.format(timestamp)))
  }
  if (period === '1w') return timestamp - start < 7 * DAY
  const length = period === '1M' ? 7 : 10
  return tokyoDate(start).slice(0, length) === tokyoDate(timestamp).slice(0, length)
}

/** 包含该时刻的 K 线序号。该时刻没有 K 线（停牌、休市、尚未加载）时返回 null，不归到邻近的 K 线。 */
export function barIndexAt(bars: readonly Bar[], timestamp: number, period: PeriodId): number | null {
  const index = lastIndexAtOrBefore(bars, timestamp)
  const bar = bars[index]
  return bar && covers(bar.timestamp, timestamp, period) ? index : null
}
