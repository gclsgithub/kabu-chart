import type { PeriodId } from '@kabu-chart/core'

export const EMPTY_VALUE = '—'
const TIME_ZONE = 'Asia/Tokyo'

const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const dateTimeFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})
const clockFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit' })

export const isIntraday = (period: PeriodId): boolean => !['1d', '1w', '1M'].includes(period)

export const formatTime = (timestamp: number, period: PeriodId): string =>
  (isIntraday(period) ? dateTimeFormat : dateFormat).format(timestamp)

const tradeTimeFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
})
export const formatTradeTime = (timestamp: number): string => tradeTimeFormat.format(timestamp)

export const formatClock = (timestamp: number): string => clockFormat.format(timestamp)

export function formatPrice(value: number | null, precision: number): string {
  if (value === null) return EMPTY_VALUE
  return value.toLocaleString('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision })
}

const signOf = (value: number): string => (value > 0 ? '+' : value < 0 ? '−' : '')

export function formatSigned(value: number | null, precision: number): string {
  return value === null ? EMPTY_VALUE : signOf(value) + formatPrice(Math.abs(value), precision)
}

export function formatRate(value: number | null, signed = false): string {
  if (value === null) return EMPTY_VALUE
  const text = `${Math.abs(value * 100).toFixed(2)}%`
  return signed ? signOf(value) + text : text
}

export const formatVolume = (value: number): string => value.toLocaleString('en-US', { maximumFractionDigits: 0 })

const compactFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })
export const formatCompact = (value: number): string => compactFormat.format(value)
