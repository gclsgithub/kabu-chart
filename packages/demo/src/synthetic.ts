import type { Bar, PeriodId } from '@kabu-chart/core'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** 固定日期，保证演示和测试结果可重复。东京时间 2026-12-25（周五）0 点。 */
const LAST_DAY = Date.parse('2026-12-25T00:00:00+09:00')
const DAILY_COUNT = 5000
const INTRADAY_DAYS = 20
const TOKYO_OFFSET = 9 * 60 * MINUTE
const MORNING_OPEN = 9 * 60 * MINUTE
const AFTERNOON_OPEN = (12 * 60 + 30) * MINUTE

/** mulberry32：固定种子的伪随机数 */
function createRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function tradingDays(count: number): number[] {
  const days: number[] = []
  for (let day = LAST_DAY; days.length < count; day -= DAY) {
    const weekday = new Date(day + TOKYO_OFFSET).getUTCDay()
    if (weekday !== 0 && weekday !== 6) days.push(day)
  }
  return days.reverse()
}

/** 从最后收盘价向前倒推，使不同周期的最新价一致。 */
function walkBack(times: readonly number[], lastClose: number, volatility: number, volume: number, seed: number): Bar[] {
  const random = createRandom(seed)
  const bars: Bar[] = []
  let close = lastClose
  for (const timestamp of times.toReversed()) {
    const open = Math.max(50, Math.round(close * (1 + (random() - 0.5) * volatility)))
    const high = Math.round(Math.max(open, close) * (1 + random() * volatility * 0.4))
    const low = Math.max(1, Math.round(Math.min(open, close) * (1 - random() * volatility * 0.4)))
    bars.push({ timestamp, open, high, low, close, volume: Math.round(volume * (0.4 + random() * 1.6)) * 100 })
    close = open
  }
  return bars.reverse()
}

function minuteTimes(): number[] {
  const morning = Array.from({ length: 150 }, (_, i) => 9 * 60 + i)
  const afternoon = Array.from({ length: 180 }, (_, i) => 12 * 60 + 30 + i)
  return tradingDays(INTRADAY_DAYS).flatMap((day) => [...morning, ...afternoon].map((minute) => day + minute * MINUTE))
}

function aggregate(bars: readonly Bar[], bucketOf: (timestamp: number) => number): Bar[] {
  const groups = Map.groupBy(bars, (bar) => bucketOf(bar.timestamp))
  return [...groups].map(([timestamp, group]) => ({
    timestamp,
    open: group[0]!.open,
    high: Math.max(...group.map((bar) => bar.high)),
    low: Math.min(...group.map((bar) => bar.low)),
    close: group.at(-1)!.close,
    volume: group.reduce((sum, bar) => sum + bar.volume, 0),
  }))
}

const weekStart = (timestamp: number): number => {
  const weekday = new Date(timestamp + TOKYO_OFFSET).getUTCDay()
  return timestamp - ((weekday + 6) % 7) * DAY
}
const monthStart = (timestamp: number): number => {
  const date = new Date(timestamp + TOKYO_OFFSET)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) - TOKYO_OFFSET
}
/** 上午从 9:00、下午从 12:30 开始分段，K 线不跨午休。 */
const minutes = (span: number) => (timestamp: number): number => {
  const elapsed = (timestamp + TOKYO_OFFSET) % DAY
  const open = elapsed < AFTERNOON_OPEN ? MORNING_OPEN : AFTERNOON_OPEN
  return timestamp - ((elapsed - open) % (span * MINUTE))
}

export function createSyntheticBars(seed: number, lastClose: number): Record<PeriodId, readonly Bar[]> {
  const daily = walkBack(tradingDays(DAILY_COUNT), lastClose, 0.03, 8000, seed)
  const minute = walkBack(minuteTimes(), lastClose, 0.002, 30, seed + 1)
  return {
    timeline: minute, '1m': minute,
    '5m': aggregate(minute, minutes(5)), '15m': aggregate(minute, minutes(15)), '60m': aggregate(minute, minutes(60)),
    '1d': daily, '1w': aggregate(daily, weekStart), '1M': aggregate(daily, monthStart),
  }
}
