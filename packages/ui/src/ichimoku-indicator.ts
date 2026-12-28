import { ichimoku, type Bar, type IchimokuParams, type IchimokuPoint } from '@kabu-chart/core'
import { registerIndicator, type IndicatorDrawParams } from 'klinecharts'
import { guardCalc, guardDraw, hasFailed, type IndicatorErrorSink } from './guard'

export const ICHIMOKU = 'KABU_ICHIMOKU'
const CLOUD_ALPHA = 0.14
const LINES = ['tenkan', 'kijun', 'senkouA', 'senkouB', 'chikou'] as const
type Line = (typeof LINES)[number]

export interface IchimokuExtend extends IndicatorErrorSink {
  readonly labels: Readonly<Record<Line, string>>
  readonly failedLabel: string
  readonly cloud: { readonly rising: string; readonly falling: string }
}

interface Edge { readonly x: number; readonly a: number; readonly b: number }

/** 两条先行带在两点之间交叉时，从交点分开，避免颜色画错。 */
export function splitAtCross(left: Edge, right: Edge): readonly (readonly [Edge, Edge])[] {
  const before = left.a - left.b
  const after = right.a - right.b
  if (before * after >= 0) return [[left, right]]
  const ratio = before / (before - after)
  const y = left.a + (right.a - left.a) * ratio
  const cross = { x: left.x + (right.x - left.x) * ratio, a: y, b: y }
  return [[left, cross], [cross, right]]
}

function drawCloud({ ctx, chart, indicator, xAxis, yAxis }: IndicatorDrawParams<IchimokuPoint, number, IchimokuExtend>): boolean {
  const { rising, falling } = indicator.extendData.cloud
  const edgeAt = (index: number): Edge | null => {
    const point = indicator.result[index]
    if (!point || point.senkouA === null || point.senkouB === null) return null
    return { x: xAxis.convertToPixel(index), a: yAxis.convertToPixel(point.senkouA), b: yAxis.convertToPixel(point.senkouB) }
  }
  const { realFrom, realTo } = chart.getVisibleRange()
  ctx.globalCompositeOperation = 'destination-over'
  ctx.globalAlpha = CLOUD_ALPHA
  for (let index = Math.max(0, realFrom - 1); index <= realTo; index += 1) {
    const left = edgeAt(index)
    const right = edgeAt(index + 1)
    if (!left || !right) continue
    for (const [from, to] of splitAtCross(left, right)) {
      // 像素坐标向下增大，a 在 b 上方表示先行带 1 较高
      ctx.fillStyle = from.a + to.a <= from.b + to.b ? rising : falling
      ctx.beginPath()
      ctx.moveTo(from.x, from.a)
      ctx.lineTo(to.x, to.a)
      ctx.lineTo(to.x, to.b)
      ctx.lineTo(from.x, from.b)
      ctx.fill()
    }
  }
  // 返回 false，五条线仍由 KLineChart 绘制
  return false
}

export function registerIchimoku(): void {
  registerIndicator<IchimokuPoint, number, IchimokuExtend>({
    name: ICHIMOKU,
    series: 'price',
    figures: LINES.map((key) => ({ key, type: 'line' })),
    calc: guardCalc((bars, { calcParams }) => ichimoku(bars as Bar[], calcParams as unknown as IchimokuParams)),
    draw: guardDraw(drawCloud),
    createTooltipDataSource: ({ indicator, crosshair, chart }) => {
      const { labels, failedLabel } = indicator.extendData as IchimokuExtend
      if (hasFailed(indicator)) return { name: '', calcParamsText: '', features: [], legends: [{ title: failedLabel, value: '' }] }
      const point = indicator.result[crosshair.dataIndex ?? chart.getDataList().length - 1]
      return {
        name: '', calcParamsText: '', features: [],
        legends: LINES.map((line, index) => {
          const color = indicator.styles?.lines?.[index]?.color ?? ''
          const value = point?.[line]
          return {
            title: { text: `${labels[line]} `, color },
            value: { text: value == null ? '—' : value.toFixed(indicator.precision), color },
          }
        }),
      }
    },
  })
}
