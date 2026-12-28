import type { PriceLimits, TickClass } from '@kabu-chart/rules-jp'
import type { MarginBalance } from './margin'

export const PERIODS = ['timeline', '1m', '5m', '15m', '60m', '1d', '1w', '1M'] as const
export type PeriodId = (typeof PERIODS)[number]

export interface Bar {
  /** K 线开始时刻，UTC 毫秒。日、周、月线使用东京时间当天 0 点。 */
  readonly timestamp: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
  readonly volume: number
}

export interface SymbolMeta {
  readonly code: string
  readonly name: string
  readonly market: string
  readonly tickClass: TickClass
  readonly pricePrecision: number
  /** 基準値段 */
  readonly basePrice: number
  /** 价格和成交量是否已复权，两者必须口径一致 */
  readonly adjusted: boolean
  /** 当日涨跌停价格，优先于规则表计算值 */
  readonly priceLimits?: PriceLimits
}

export interface FloatShares {
  /** 生效日期，东京时间，YYYY-MM-DD */
  readonly effectiveFrom: string
  readonly shares: number
}

export interface BarRequest {
  readonly code: string
  readonly period: PeriodId
  /** 只返回早于该时刻的 K 线；null 表示最新一页 */
  readonly before: number | null
  readonly limit: number
  readonly signal: AbortSignal
}

export interface BarPage {
  /** 按时间升序 */
  readonly bars: readonly Bar[]
  /** 是否还有更早的数据 */
  readonly hasMore: boolean
}

export type StreamStatus = 'live' | 'interrupted'

export interface StreamHandlers {
  readonly onBar: (bar: Bar) => void
  readonly onStatus: (status: StreamStatus) => void
}

export interface ChartDataAdapter {
  getSymbol(code: string, signal: AbortSignal): Promise<SymbolMeta>
  getBars(request: BarRequest): Promise<BarPage>
  subscribeBar?(request: { readonly code: string; readonly period: PeriodId }, handlers: StreamHandlers): () => void
  /** 信用残，按申込日 */
  getMarginBalance?(code: string, signal: AbortSignal): Promise<readonly MarginBalance[]>
  getFloatShares?(code: string, signal: AbortSignal): Promise<readonly FloatShares[]>
}

export type IssueCode =
  | 'invalid-bar' | 'invalid-symbol' | 'symbol-failed' | 'load-failed' | 'history-failed' | 'optional-data-failed'
  | 'invalid-rule-table' | 'invalid-trade' | 'unmatched-trade' | 'indicator-failed' | 'extension-failed'

export interface ChartIssue {
  readonly code: IssueCode
  readonly message: string
  readonly cause?: unknown
}
