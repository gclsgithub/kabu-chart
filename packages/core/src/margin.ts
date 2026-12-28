export interface MarginBalance {
  /** 申込日，东京时间，YYYY-MM-DD。不是公布日。 */
  readonly date: string
  /** 信用买残（股） */
  readonly long: number
  /** 信用卖残（股） */
  readonly short: number
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const isBalance = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value >= 0

export function findMarginProblem(history: readonly MarginBalance[]): string | null {
  if (!Array.isArray(history)) return '信用残不是数组'
  const invalid = history.findIndex((item) =>
    !item || !DATE_PATTERN.test(item.date) || Number.isNaN(Date.parse(item.date)) || !isBalance(item.long) || !isBalance(item.short))
  return invalid === -1 ? null : `第 ${invalid + 1} 条信用残无效`
}

/** date 当天或之前最近一次的数据。调用方必须同时显示它的申込日。 */
export function marginAt(history: readonly MarginBalance[], date: string): MarginBalance | null {
  return history
    .filter((item) => item.date <= date)
    .reduce<MarginBalance | null>((latest, item) => (latest === null || item.date > latest.date ? item : latest), null)
}

/** 信用倍率 = 买残 ÷ 卖残。卖残为零时没有意义，返回 null。 */
export const marginRatio = ({ long, short }: MarginBalance): number | null => (short === 0 ? null : long / short)

export const marginTimestamp = ({ date }: MarginBalance): number => Date.parse(`${date}T00:00:00+09:00`)
