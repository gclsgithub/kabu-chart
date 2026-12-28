import type { PriceLimits, RuleTable } from './types'

const MIN_PRICE = 1

/** 接入方传入的 override 优先，用于制限値幅临时扩大等情况。 */
export function priceLimitsFor(
  table: RuleTable | null,
  basePrice: number,
  override?: PriceLimits,
): PriceLimits | null {
  if (override) return override
  if (!table || !Number.isFinite(basePrice) || basePrice <= 0) return null
  const row = table.limits.find(({ below }) => below === null || basePrice < below)
  if (!row) return null
  return { upper: basePrice + row.limit, lower: Math.max(MIN_PRICE, basePrice - row.limit) }
}
