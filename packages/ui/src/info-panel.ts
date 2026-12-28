import type { BarInfo, PeriodId, TradeGroup } from '@kabu-chart/core'
import { element } from './dom'
import { formatPrice, formatRate, formatSigned, formatTime, formatVolume } from './format'
import type { MessageKey } from './i18n'

export interface InfoContext {
  readonly period: PeriodId
  readonly precision: number
  readonly messages: Record<MessageKey, string>
  /** 当前 K 线上的成交，键盘用户从这里读取 */
  readonly trades?: readonly TradeGroup[]
}

type Direction = 'up' | 'down' | 'flat'

export function directionOf(change: number | null): Direction {
  if (change === null || change === 0) return 'flat'
  return change > 0 ? 'up' : 'down'
}

export function infoRows(info: BarInfo, { period, precision, messages, trades = [] }: InfoContext) {
  const direction = directionOf(info.change)
  const price = (value: number | null): string => formatPrice(value, precision)
  const rows: { label: string; value: string; direction?: Direction; isAverage?: boolean }[] = [
    { label: messages['info.date'], value: formatTime(info.timestamp, period) },
    { label: messages['info.open'], value: price(info.open) },
    { label: messages['info.high'], value: price(info.high) },
    { label: messages['info.low'], value: price(info.low) },
    { label: messages['info.close'], value: price(info.close), direction },
    {
      label: messages['info.change'], direction,
      value: `${formatSigned(info.change, precision)} (${formatRate(info.changeRate, true)})`,
    },
    { label: messages['info.amplitude'], value: formatRate(info.amplitude) },
    { label: messages['info.volume'], value: formatVolume(info.volume) },
    { label: messages['info.turnover'], value: formatRate(info.turnoverRate) },
    ...info.averages.map(({ period: days, value }) => ({
      label: `MA${days}`, isAverage: true, value: formatPrice(value, Math.max(precision, 1)),
    })),
    ...trades.map(({ side, quantity, averagePrice }) => ({
      label: messages[`trade.${side}`], value: `${formatVolume(quantity)} @ ${formatPrice(averagePrice, Math.max(precision, 1))}`,
    })),
  ]
  return rows
}

/** 面板放在光标的另一侧，不遮挡当前 K 线。 */
export const panelSide = (cursorX: number, width: number): 'left' | 'right' => (cursorX < width / 2 ? 'right' : 'left')

export function renderInfoPanel(panel: HTMLElement, info: BarInfo | null, side: 'left' | 'right', context: InfoContext): void {
  panel.hidden = info === null
  if (!info) return
  panel.dataset.side = side
  panel.replaceChildren(
    ...infoRows(info, context).flatMap(({ label, value, direction, isAverage }) => {
      const attributes: Record<string, string> = isAverage ? { class: 'average' } : {}
      return [
        element('dt', attributes, label),
        element('dd', direction ? { ...attributes, 'data-direction': direction } : attributes, value),
      ]
    }),
  )
}

const PANEL_MARGIN = 4

/** 放不下时省略均线，图例里有同样的数值；与左下角的明细重叠时移到它旁边。 */
export function fitInfoPanel(panel: HTMLElement, detail: HTMLElement, height: number): void {
  panel.removeAttribute('data-compact')
  panel.style.removeProperty('left')
  if (panel.hidden) return
  const bottom = (): number => panel.offsetTop + panel.offsetHeight
  if (bottom() > height - PANEL_MARGIN) panel.setAttribute('data-compact', '')
  if (panel.dataset.side !== 'left' || detail.hidden || bottom() <= detail.offsetTop) return
  panel.style.left = `${detail.offsetLeft + detail.offsetWidth + PANEL_MARGIN}px`
}
