import { sessionBoundary } from '@kabu-chart/rules-jp'
import { registerIndicator, registerOverlay } from 'klinecharts'
import { registerIchimoku } from './ichimoku-indicator'
import { guardDraw, type IndicatorErrorSink } from './guard'
import type { PriceScale } from './extensions'
import { registerMargin } from './margin-indicator'
import { visibleSessionLines, type SessionLine } from './session-lines'
import { registerOverlays } from './overlay-templates'

export const SESSION_DIVIDER = 'KABU_SESSION_DIVIDER'
export const LIMIT_LINE = 'kabuLimitLine'
const LUNCH_DASH = [3, 4]

let isRegistered = false

/** 向 KLineChart 注册全部自定义指标和图层。重复调用无副作用。 */
export function registerChartExtensions(): void {
  if (isRegistered) return
  isRegistered = true
  registerIchimoku()
  registerScaleProbe()
  registerMargin()
  registerOverlays()

  registerIndicator<object, unknown, { color: string }>({
    name: SESSION_DIVIDER,
    figures: [],
    calc: (bars) => bars.map(() => ({})),
    createTooltipDataSource: () => ({ name: '', calcParamsText: '', features: [], legends: [] }),
    draw: ({ ctx, chart, bounding, xAxis, indicator }) => {
      const bars = chart.getDataList()
      const { from, to } = chart.getVisibleRange()
      const halfBar = chart.getBarSpace().bar / 2
      const lines: SessionLine[] = []
      for (let index = Math.max(1, from); index < to; index += 1) {
        const previous = bars[index - 1]
        const current = bars[index]
        if (!previous || !current) continue
        const boundary = sessionBoundary(previous.timestamp, current.timestamp)
        if (boundary === 'none') continue
        lines.push({ x: Math.round(xAxis.convertToPixel(index) - halfBar) + 0.5, boundary })
      }
      ctx.save()
      ctx.strokeStyle = indicator.extendData.color
      ctx.lineWidth = 1
      for (const { x, boundary } of visibleSessionLines(lines)) {
        ctx.setLineDash(boundary === 'lunch' ? LUNCH_DASH : [])
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, bounding.height)
        ctx.stroke()
      }
      ctx.restore()
      return true
    },
  })

  registerOverlay<{ label: string; color: string }>({
    name: LIMIT_LINE,
    totalStep: 2,
    lock: true,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, bounding, overlay }) => {
      const y = coordinates[0]?.y
      if (y === undefined) return []
      const { label, color } = overlay.extendData
      return [
        {
          type: 'line', ignoreEvent: true,
          attrs: { coordinates: [{ x: 0, y }, { x: bounding.width, y }] },
          styles: { style: 'dashed', dashedValue: [6, 4], color },
        },
        {
          type: 'text', ignoreEvent: true,
          attrs: { x: bounding.width - 4, y, text: label, align: 'right', baseline: 'bottom' },
          styles: { color, backgroundColor: 'transparent' },
        },
      ]
    },
  })
}

export const SCALE_PROBE = 'KABU_SCALE_PROBE'
export interface ScaleProbeExtend extends IndicatorErrorSink {
  readonly onDraw: (scale: PriceScale) => void
}

/** 自己不画任何东西，只在主图每次绘制时把价格刻度告诉扩展。 */
function registerScaleProbe(): void {
  registerIndicator<never, never, ScaleProbeExtend>({
    name: SCALE_PROBE,
    figures: [],
    calc: () => [],
    draw: guardDraw(({ indicator, yAxis, bounding }) => {
      indicator.extendData.onDraw({ toY: (price) => yAxis.convertToPixel(price), toPrice: (y) => yAxis.convertFromPixel(y), height: bounding.height })
      return true
    }),
    createTooltipDataSource: () => ({ name: '', calcParamsText: '', features: [], legends: [] }),
  })
}
