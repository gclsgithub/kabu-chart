import type { PeriodId, RangeStats, TradeGroup } from '@kabu-chart/core'
import { button, element } from './dom'
import { formatPrice, formatRate, formatSigned, formatTime, formatTradeTime, formatVolume } from './format'
import type { MessageKey } from './i18n'
import { directionOf } from './info-panel'

type Messages = Record<MessageKey, string>

export type Detail =
  | { readonly kind: 'hint'; readonly key: MessageKey }
  | { readonly kind: 'range'; readonly stats: RangeStats }
  | { readonly kind: 'trades'; readonly group: TradeGroup }
  | { readonly kind: 'drawing'; readonly id: string }

export interface DetailContext {
  readonly messages: Messages
  readonly period: PeriodId
  readonly precision: number
  readonly onClose: () => void
  readonly onDelete: (id: string) => void
}

function rangeRows(stats: RangeStats, { messages, period, precision }: DetailContext): readonly (readonly [string, string, string?])[] {
  return [
    [messages['range.period'], `${formatTime(stats.from, period)} – ${formatTime(stats.to, period)}`],
    [messages['info.change'], `${formatSigned(stats.change, precision)} (${formatRate(stats.changeRate, true)})`, directionOf(stats.change)],
    [messages['info.high'], formatPrice(stats.high, precision)],
    [messages['info.low'], formatPrice(stats.low, precision)],
    [messages['info.amplitude'], formatRate(stats.amplitude)],
    [messages['info.volume'], formatVolume(stats.volume)],
    [messages['range.count'], String(stats.count)],
  ]
}

function rowsOf(detail: Detail, context: DetailContext): readonly (readonly [string, string, string?])[] {
  if (detail.kind === 'range') return rangeRows(detail.stats, context)
  if (detail.kind !== 'trades') return []
  return detail.group.trades.map(({ timestamp, price, quantity }) =>
    [formatTradeTime(timestamp), `${formatVolume(quantity)} @ ${formatPrice(price, context.precision)}`])
}

function titleOf(detail: Detail, { messages, precision }: DetailContext): string {
  switch (detail.kind) {
    case 'hint': return messages[detail.key]
    case 'range': return messages['action.range']
    case 'drawing': return messages['detail.drawing']
    case 'trades': {
      const { side, quantity, averagePrice } = detail.group
      return `${messages[`trade.${side}`]} ${formatVolume(quantity)} @ ${formatPrice(averagePrice, Math.max(precision, 1))}`
    }
  }
}

/** 行情推送时只更新数值，保留按钮和键盘焦点，也不让读屏软件反复朗读。 */
function updateValues(panel: HTMLElement, rows: ReturnType<typeof rowsOf>): void {
  panel.querySelector('dl')?.setAttribute('aria-live', 'off')
  panel.querySelectorAll('dd').forEach((node, index) => {
    const [, value = '', direction] = rows[index] ?? []
    if (node.textContent !== value) node.textContent = value
    if (direction) node.dataset.direction = direction
  })
}

/** 区间统计、成交明细、画线操作共用的面板，同时只显示一种。 */
export function renderDetailPanel(panel: HTMLElement, detail: Detail | null, context: DetailContext): void {
  panel.hidden = detail === null
  if (!detail) {
    delete panel.dataset.layout
    return
  }
  const { messages, onClose, onDelete } = context
  const rows = rowsOf(detail, context)
  const title = titleOf(detail, context)
  const layout = JSON.stringify([detail.kind, detail.kind === 'drawing' ? detail.id : null, title, rows.map(([label]) => label)])
  if (panel.dataset.layout === layout) return updateValues(panel, rows)
  panel.dataset.layout = layout
  panel.replaceChildren(
    element('div', { class: 'detail-head' },
      element('strong', {}, title),
      ...(detail.kind === 'drawing' ? [button({ class: 'retry' }, messages['action.delete'], () => onDelete(detail.id))] : []),
      button({ 'aria-label': messages['action.close'] }, '✕', onClose)),
    ...(rows.length > 0 ? [element('dl', {}, ...rows.flatMap(([label, value, direction]) => [
      element('dt', {}, label), element('dd', direction ? { 'data-direction': direction } : {}, value),
    ]))] : []),
  )
}
