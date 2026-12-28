import type { TradeSide } from '@kabu-chart/core'
import { registerOverlay, type OverlayFigure } from 'klinecharts'

export const RANGE_OVERLAY = 'kabuRange'
export const TRADE_OVERLAY = 'kabuTrade'
export const TAP_SIZE = 44
const MARK_GAP = 6
const MARK_SIZE = 12
const MARK_HEIGHT = MARK_SIZE + 4

export interface TradeMark {
  readonly side: TradeSide
  readonly text: string
  readonly color: string
  readonly surface: string
}

export function registerOverlays(): void {
  registerOverlay<{ readonly color: string }>({
    name: RANGE_OVERLAY,
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, bounding, overlay }) => {
      const { color } = overlay.extendData
      const lines = coordinates.map(({ x }): OverlayFigure => ({
        type: 'line', attrs: { coordinates: [{ x, y: 0 }, { x, y: bounding.height }] }, styles: { color },
      }))
      const [start, end] = coordinates
      if (!start || !end) return lines
      const area: OverlayFigure = {
        type: 'rect', ignoreEvent: true,
        attrs: { x: Math.min(start.x, end.x), y: 0, width: Math.abs(end.x - start.x), height: bounding.height },
        styles: { style: 'fill', color: `${color}1f` },
      }
      return [area, ...lines]
    },
  })

  registerOverlay<TradeMark>({
    name: TRADE_OVERLAY,
    totalStep: 2,
    lock: true,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, overlay }) => {
      const point = coordinates[0]
      if (!point) return []
      const { side, text, color, surface } = overlay.extendData
      const isBuy = side === 'buy'
      const y = isBuy ? point.y + MARK_GAP : point.y - MARK_GAP
      const middle = isBuy ? y + MARK_HEIGHT / 2 : y - MARK_HEIGHT / 2
      return [
        {
          type: 'text', ignoreEvent: true,
          attrs: { x: point.x, y, text, align: 'center', baseline: isBuy ? 'top' : 'bottom' },
          styles: { color: surface, backgroundColor: color, borderColor: color, size: MARK_SIZE, paddingLeft: 3, paddingRight: 3, paddingTop: 2, paddingBottom: 2 },
        },
        {
          // 透明的点击区域，只响应点击，不影响光标
          type: 'rect', ignoreEvent: ['onMouseMove', 'onMouseEnter', 'onMouseLeave', 'onPressedMoveStart', 'onPressedMoving', 'onPressedMoveEnd', 'onRightClick', 'onDoubleClick', 'onSelected', 'onDeselected'],
          attrs: { x: point.x - TAP_SIZE / 2, y: middle - TAP_SIZE / 2, width: TAP_SIZE, height: TAP_SIZE },
          styles: { style: 'fill', color: 'transparent' },
        },
      ]
    },
  })
}
