import { tokyoDate } from '@kabu-chart/rules-jp'
import type { Bar, PeriodId } from './types'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const TOKYO_OFFSET = 9 * 60 * MINUTE
const INTRADAY_SPANS: Partial<Record<PeriodId, number>> = {
  timeline: MINUTE, '1m': MINUTE, '5m': 5 * MINUTE, '15m': 15 * MINUTE, '60m': 60 * MINUTE,
}
/** 东证从这一天起把收盘从 15:00 延到 15:30 */
const EXTENDED_SESSION_FROM = '2024-11-05'
const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit' })

/** 前场和后场的收盘成交落在时段结束的那一分钟，归入最后一根 K 线 */
function isClosingMinute(timestamp: number): boolean {
  const afternoonClose = tokyoDate(timestamp) < EXTENDED_SESSION_FROM ? '15:00' : '15:30'
  return ['11:30', afternoonClose].includes(clock.format(timestamp))
}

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
    return elapsed < span || (elapsed < span + MINUTE && isClosingMinute(timestamp))
  }
  if (period === '1w') return timestamp - start < 7 * DAY
  const length = period === '1M' ? 7 : 10
  return tokyoDate(start).slice(0, length) === tokyoDate(timestamp).slice(0, length)
}

/** 一根 K 线覆盖的最后一个日期（YYYY-MM-DD）。月线返回当月 31 日，只用于比较大小。 */
export function lastDateOf(start: number, period: PeriodId): string {
  if (period === '1w') return tokyoDate(start + 6 * DAY)
  return period === '1M' ? `${tokyoDate(start).slice(0, 7)}-31` : tokyoDate(start)
}

/** 包含该时刻的 K 线序号。该时刻没有 K 线（停牌、休市、尚未加载）时返回 null，不归到邻近的 K 线。 */
export function barIndexAt(bars: readonly Bar[], timestamp: number, period: PeriodId): number | null {
  const index = lastIndexAtOrBefore(bars, timestamp)
  const bar = bars[index]
  return bar && covers(bar.timestamp, timestamp, period) ? index : null
}

/** K 线结束时刻（不含） */
export function barEnd(start: number, period: PeriodId): number {
  const span = INTRADAY_SPANS[period]
  if (span !== undefined) return start + span
  if (period === '1w') return start + 7 * DAY
  if (period === '1d') return start + DAY
  const [year = 0, month = 1] = tokyoDate(start).split('-').map(Number)
  return Date.UTC(year, month, 1) - TOKYO_OFFSET
}

/**
 * 另一张图上一根 K 线的时间段 [start, end)，对应这里的哪一根。
 * 这里周期较短时取该段内最后一根，较长时取包含它的那一根，没有时返回 null。
 */
export function barIndexForSpan(
  bars: readonly Bar[], span: { readonly start: number; readonly end: number }, period: PeriodId,
): number | null {
  const last = lastIndexAtOrBefore(bars, span.end - 1)
  const bar = bars[last]
  if (bar && bar.timestamp >= span.start) return last
  return barIndexAt(bars, span.start, period)
}
