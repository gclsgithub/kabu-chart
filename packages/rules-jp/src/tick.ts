import type { RuleTable, TickClass } from './types'

export type RoundingMode = 'nearest' | 'down' | 'up'

const ROUNDING = { nearest: Math.round, down: Math.floor, up: Math.ceil } as const
/** 抵消 0.1 这类小数的二进制误差 */
const PRECISION = 1e6

const clean = (value: number): number => Math.round(value * PRECISION) / PRECISION

export function tickSizeFor(table: RuleTable, tickClass: TickClass, price: number): number {
  if (!Number.isFinite(price) || price <= 0) throw new RangeError(`价格无效: ${price}`)
  const row = table.ticks[tickClass].find(({ upTo }) => upTo === null || price <= upTo)
  if (!row) throw new Error('呼値表缺少最后一行')
  return row.tick
}

export function roundToTick(
  table: RuleTable,
  tickClass: TickClass,
  price: number,
  mode: RoundingMode = 'nearest',
): number {
  const tick = tickSizeFor(table, tickClass, price)
  return clean(ROUNDING[mode](clean(price / tick)) * tick)
}
