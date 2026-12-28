import { sessionBoundary } from '@kabu-chart/rules-jp'
import { registerIndicator, registerOverlay } from 'klinecharts'
import { registerIchimoku } from './ichimoku-indicator'
import { registerMargin } from './margin-indicator'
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
      ctx.save()
      ctx.strokeStyle = indicator.extendData.color
      ctx.lineWidth = 1
      for (let index = Math.max(1, from); index < to; index += 1) {
        const previous = bars[index - 1]
        const current = bars[index]
        if (!previous || !current) continue
        const boundary = sessionBoundary(previous.timestamp, current.timestamp)
        if (boundary === 'none') continue
        const x = Math.round(xAxis.convertToPixel(index) - halfBar) + 0.5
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
