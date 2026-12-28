export type TickClass = 'standard' | 'topix500'

/** 价格在 upTo 以下（含）时使用 tick。最后一行的 upTo 为 null，表示没有上限。 */
export interface TickRow {
  readonly upTo: number | null
  readonly tick: number
}

/** 基準値段未满 below 时使用 limit。最后一行的 below 为 null。 */
export interface LimitRow {
  readonly below: number | null
  readonly limit: number
}

export interface RuleTable {
  /** 生效日期，东京时间，YYYY-MM-DD */
  readonly effectiveFrom: string
  readonly source: { readonly url: string; readonly checkedOn: string }
  readonly ticks: Readonly<Record<TickClass, readonly TickRow[]>>
  readonly limits: readonly LimitRow[]
}

export interface PriceLimits {
  readonly upper: number
  readonly lower: number
}
