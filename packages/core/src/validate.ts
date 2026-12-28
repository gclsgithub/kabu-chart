import type { Bar, FloatShares, SymbolMeta } from './types'

const MAX_PRICE_PRECISION = 8
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const isPositive = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value > 0

function barProblem(bar: Bar): string | null {
  if (typeof bar !== 'object' || bar === null) return '不是对象'
  if (!Number.isInteger(bar.timestamp) || bar.timestamp <= 0) return '时间戳无效'
  if (![bar.open, bar.high, bar.low, bar.close].every(isPositive)) return '价格无效'
  if (bar.high < Math.max(bar.open, bar.close, bar.low)) return '最高价低于其他价格'
  if (bar.low > Math.min(bar.open, bar.close)) return '最低价高于其他价格'
  if (!Number.isFinite(bar.volume) || bar.volume < 0) return '成交量无效'
  return null
}

export interface ValidatedBars {
  readonly bars: readonly Bar[]
  readonly problems: readonly string[]
}

/** 保留有效且时间严格递增的 K 线，其余逐条说明原因。before 为不含的上限。 */
export function validateBars(input: readonly Bar[], before: number | null = null): ValidatedBars {
  if (!Array.isArray(input)) return { bars: [], problems: ['K 线数据不是数组'] }
  const bars: Bar[] = []
  const problems: string[] = []
  for (const [index, bar] of input.entries()) {
    const previous = bars.at(-1)
    const problem =
      barProblem(bar) ??
      (previous && bar.timestamp <= previous.timestamp ? '时间没有递增' : null) ??
      (before !== null && bar.timestamp >= before ? '时间超出请求范围' : null)
    if (problem) problems.push(`第 ${index + 1} 根: ${problem}`)
    else bars.push(bar)
  }
  return { bars, problems }
}

export function findSymbolProblem(symbol: SymbolMeta): string | null {
  if (typeof symbol !== 'object' || symbol === null) return '品种信息不是对象'
  if (!symbol.code || !symbol.name) return '缺少代码或名称'
  if (symbol.tickClass !== 'standard' && symbol.tickClass !== 'topix500') return '呼値类别无效'
  const precision = symbol.pricePrecision
  if (!Number.isInteger(precision) || precision < 0 || precision > MAX_PRICE_PRECISION) return '价格小数位无效'
  if (!isPositive(symbol.basePrice)) return '基準値段无效'
  if (typeof symbol.adjusted !== 'boolean') return '没有声明是否已复权'
  const limits = symbol.priceLimits
  if (limits && !(isPositive(limits.lower) && limits.upper > limits.lower)) return '涨跌停价格无效'
  return null
}

export function findFloatSharesProblem(history: readonly FloatShares[]): string | null {
  if (!Array.isArray(history)) return '流通股数不是数组'
  const invalid = history.findIndex((item) => !item || !DATE_PATTERN.test(item.effectiveFrom) || !isPositive(item.shares))
  return invalid === -1 ? null : `第 ${invalid + 1} 条流通股数无效`
}
