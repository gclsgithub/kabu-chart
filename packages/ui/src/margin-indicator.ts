import { barIndexAt, marginAt, marginRatio, marginTimestamp, type Bar, type MarginBalance, type PeriodId } from '@kabu-chart/core'
import { tokyoDate } from '@kabu-chart/rules-jp'
import { registerIndicator, type IndicatorDrawParams, type KLineData } from 'klinecharts'
import { formatCompact } from './format'
import { guardCalc, guardDraw, hasFailed, type IndicatorErrorSink } from './guard'

export const MARGIN = 'KABU_MARGIN'
const MIN_COLUMN_WIDTH = 2
const COLUMN_RATIO = 0.42

export interface MarginExtend extends IndicatorErrorSink {
  readonly history: readonly MarginBalance[]
  readonly period: PeriodId
  readonly labels: { readonly long: string; readonly short: string; readonly ratio: string; readonly date: string; readonly empty: string; readonly failed: string }
  readonly colors: { readonly long: string; readonly short: string; readonly text: string }
}

interface MarginPoint {
  readonly long?: number
  readonly short?: number
}

/** 只在申込日所在的 K 线放数据，两次公布之间留空。 */
export function marginPoints(bars: readonly Bar[], history: readonly MarginBalance[], period: PeriodId): MarginPoint[] {
  const ordered = history.toSorted((a, b) => a.date.localeCompare(b.date))
  const byIndex = new Map(ordered.map((item) => [barIndexAt(bars, marginTimestamp(item), period), item]))
  return bars.map((_, index) => {
    const item = byIndex.get(index)
    return item ? { long: item.long, short: item.short } : {}
  })
}

export function marginLegends(history: readonly MarginBalance[], bar: KLineData | undefined, { labels, colors }: MarginExtend) {
  const legend = (title: string, value: string, color: string) => ({ title: { text: title, color }, value: { text: value, color } })
  const latest = bar ? marginAt(history, tokyoDate(bar.timestamp)) : null
  if (!latest) return [legend(labels.empty, '', colors.text)]
  const ratio = marginRatio(latest)
  return [
    legend(`${labels.long} `, formatCompact(latest.long), colors.long),
    legend(`${labels.short} `, formatCompact(latest.short), colors.short),
    legend(`${labels.ratio} `, ratio === null ? '—' : ratio.toFixed(2), colors.text),
    legend(`${labels.date} `, latest.date, colors.text),
  ]
}

function drawColumns({ ctx, chart, indicator, xAxis, yAxis }: IndicatorDrawParams<MarginPoint, unknown, MarginExtend>): boolean {
  const { from, to } = chart.getVisibleRange()
  const { colors } = indicator.extendData
  const width = Math.max(MIN_COLUMN_WIDTH, chart.getBarSpace().bar * COLUMN_RATIO)
  const bottom = yAxis.convertToPixel(0)
  for (let index = from; index < to; index += 1) {
    const point = indicator.result[index]
    if (point?.long === undefined || point.short === undefined) continue
    const x = xAxis.convertToPixel(index)
    const columns = [[x - width, point.long, colors.long], [x, point.short, colors.short]] as const
    for (const [left, value, color] of columns) {
      const top = yAxis.convertToPixel(value)
      ctx.fillStyle = color
      ctx.fillRect(left, top, width, bottom - top)
    }
  }
  return true
}

export function registerMargin(): void {
  registerIndicator<MarginPoint, unknown, MarginExtend>({
    name: MARGIN,
    series: 'volume',
    precision: 0,
    shouldFormatBigNumber: true,
    minValue: 0,
    figures: [{ key: 'long' }, { key: 'short' }],
    calc: guardCalc((bars, { extendData: { history, period } }) => marginPoints(bars as Bar[], history, period)),
    draw: guardDraw(drawColumns),
    createTooltipDataSource: ({ chart, indicator, crosshair }) => {
      const extendData = indicator.extendData as MarginExtend
      const bars = chart.getDataList()
      const { text } = extendData.colors
      return {
        name: '', calcParamsText: '', features: [],
        legends: hasFailed(indicator)
          ? [{ title: { text: extendData.labels.failed, color: text }, value: { text: '', color: text } }]
          : marginLegends(extendData.history, bars[Math.min(crosshair.dataIndex ?? Infinity, bars.length - 1)], extendData),
      }
    },
  })
}
