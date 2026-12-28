import type { Indicator, IndicatorCalcCallback, IndicatorDrawCallback } from 'klinecharts'

/** 我们自己的指标都要在 extendData 里提供错误回调 */
export interface IndicatorErrorSink {
  readonly onError: (error: unknown) => void
}

const failed = new WeakSet<object>()

/** 上一次计算或绘制失败的指标，图例显示"无法显示"。 */
export const hasFailed = (indicator: object): boolean => failed.has(indicator)

/**
 * KLineChart 会吞掉 calc 的异常，并继续显示旧结果。
 * 这里改为清空该指标并上报，其他指标和 K 线不受影响。
 */
export function guardCalc<D, C, E extends IndicatorErrorSink>(
  calc: (...args: Parameters<IndicatorCalcCallback<D, C, E>>) => D[],
): IndicatorCalcCallback<D, C, E> {
  return (bars, indicator) => {
    try {
      const result = calc(bars, indicator)
      failed.delete(indicator)
      return result
    } catch (error) {
      failed.add(indicator)
      indicator.extendData.onError(error)
      return []
    }
  }
}

/** draw 的异常会中断整个图表的绘制，所以必须在这里拦住。 */
export function guardDraw<D, C, E extends IndicatorErrorSink>(draw: IndicatorDrawCallback<D, C, E>): IndicatorDrawCallback<D, C, E> {
  return (params) => {
    const indicator: Indicator<D, C, E> = params.indicator
    if (failed.has(indicator)) return true
    try {
      return draw(params)
    } catch (error) {
      failed.add(indicator)
      indicator.extendData.onError(error)
      return true
    }
  }
}
