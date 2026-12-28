export type SessionPhase = 'closed' | 'morning' | 'lunch' | 'afternoon' | 'pre-closing'
export type SessionBoundary = 'none' | 'lunch' | 'day'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** 日本没有夏令时，固定 UTC+9 */
const TOKYO_OFFSET = 9 * 60 * MINUTE

const at = (hour: number, minute: number): number => hour * 60 + minute
const MORNING_OPEN = at(9, 0)
const MORNING_CLOSE = at(11, 30)
/** 用正午判断午休，兼容 11:30 收盘 K 线和按整点切分的 60 分钟线 */
const NOON = at(12, 0)
const AFTERNOON_OPEN = at(12, 30)
const PRE_CLOSING = at(15, 25)
const AFTERNOON_CLOSE = at(15, 30)

const tokyoDay = (timestamp: number): number => Math.floor((timestamp + TOKYO_OFFSET) / DAY)
const tokyoMinute = (timestamp: number): number =>
  Math.floor((((timestamp + TOKYO_OFFSET) % DAY) + DAY) % DAY / MINUTE)

export function tokyoDate(timestamp: number): string {
  return new Date(timestamp + TOKYO_OFFSET).toISOString().slice(0, 10)
}

/** 只判断时刻和周末，不判断节假日。适用于 2024-11-05 之后的东证交易时间。 */
export function sessionPhaseAt(timestamp: number): SessionPhase {
  const weekday = new Date(timestamp + TOKYO_OFFSET).getUTCDay()
  if (weekday === 0 || weekday === 6) return 'closed'
  const minute = tokyoMinute(timestamp)
  if (minute < MORNING_OPEN || minute >= AFTERNOON_CLOSE) return 'closed'
  if (minute < MORNING_CLOSE) return 'morning'
  if (minute < AFTERNOON_OPEN) return 'lunch'
  return minute < PRE_CLOSING ? 'afternoon' : 'pre-closing'
}

/** 相邻两根分钟 K 线之间是否跨越午休或交易日。 */
export function sessionBoundary(previous: number, next: number): SessionBoundary {
  if (tokyoDay(previous) !== tokyoDay(next)) return 'day'
  const crossesLunch = tokyoMinute(previous) < NOON && tokyoMinute(next) >= NOON
  return crossesLunch ? 'lunch' : 'none'
}
