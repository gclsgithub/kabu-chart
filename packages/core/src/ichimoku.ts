import type { Bar } from './types'

/** 转换线、基准线、先行带 2 的期数 */
export type IchimokuParams = readonly [number, number, number]
export const DEFAULT_ICHIMOKU: IchimokuParams = [9, 26, 52]
export const MAX_ICHIMOKU_PERIOD = 200

export interface IchimokuPoint {
  readonly tenkan: number | null
  readonly kijun: number | null
  readonly senkouA: number | null
  readonly senkouB: number | null
  readonly chikou: number | null
}

export function isIchimokuParams(value: unknown): value is IchimokuParams {
  return Array.isArray(value) && value.length === 3 &&
    value.every((item) => Number.isInteger(item) && item >= 1 && item <= MAX_ICHIMOKU_PERIOD)
}

/** 先行、滞后的移动根数。日本的习惯是"含当天 26 日"，所以实际移动 25 根。 */
export const ichimokuShift = ([, kijun]: IchimokuParams): number => kijun - 1

function middleAt(bars: readonly Bar[], index: number, period: number): number | null {
  if (index + 1 < period || index >= bars.length) return null
  let high = -Infinity
  let low = Infinity
  for (let i = index + 1 - period; i <= index; i += 1) {
    const bar = bars[i]!
    if (bar.high > high) high = bar.high
    if (bar.low < low) low = bar.low
  }
  return (high + low) / 2
}

/** 返回值按显示位置排列，比 K 线多出 shift 个点，用来画未来的云。 */
export function ichimoku(bars: readonly Bar[], params: IchimokuParams = DEFAULT_ICHIMOKU): IchimokuPoint[] {
  if (bars.length === 0) return []
  const [tenkanPeriod, kijunPeriod, senkouPeriod] = params
  const shift = ichimokuShift(params)
  const tenkan = bars.map((_, index) => middleAt(bars, index, tenkanPeriod))
  const kijun = bars.map((_, index) => middleAt(bars, index, kijunPeriod))
  return Array.from({ length: bars.length + shift }, (_, index) => {
    const source = index - shift
    const fast = tenkan[source] ?? null
    const slow = kijun[source] ?? null
    return {
      tenkan: tenkan[index] ?? null,
      kijun: kijun[index] ?? null,
      senkouA: fast === null || slow === null ? null : (fast + slow) / 2,
      senkouB: source < 0 ? null : middleAt(bars, source, senkouPeriod),
      chikou: bars[index + shift]?.close ?? null,
    }
  })
}
