import { barInfoAt, PERIODS, type Bar } from '@kabu-chart/core'
import { describe, expect, test } from 'vitest'
import { formatPrice, formatRate, formatSigned, formatTime, isIntraday } from '../src/format'
import { LOCALES, MESSAGES, periodKey, resolveLocale } from '../src/i18n'
import { infoRows, panelSide } from '../src/info-panel'
import { chartStyles, paletteFor } from '../src/theme'

const bar = (day: number, close: number): Bar => ({
  timestamp: Date.parse(`2026-12-0${day}T00:00:00+09:00`), open: 100, high: 120, low: 90, close, volume: 12345,
})

describe('多语言', () => {
  test.each(LOCALES)('%s 没有缺失或空白的翻译', (locale) => {
    expect(Object.keys(MESSAGES[locale]).sort()).toEqual(Object.keys(MESSAGES.ja).sort())
    expect(Object.values(MESSAGES[locale]).every((text) => text.trim().length > 0)).toBe(true)
    expect(PERIODS.every((period) => MESSAGES[locale][periodKey(period)])).toBe(true)
  })

  test('未知语言使用日文', () => {
    expect(resolveLocale(null)).toBe('ja')
    expect(resolveLocale('fr')).toBe('ja')
    expect(resolveLocale('zh-CN')).toBe('zh')
  })
})

describe('格式', () => {
  test('涨跌同时带正负号', () => {
    expect(formatSigned(1234.5, 1)).toBe('+1,234.5')
    expect(formatSigned(-3, 0)).toBe('−3')
    expect(formatSigned(0, 0)).toBe('0')
    expect(formatRate(-0.0123, true)).toBe('−1.23%')
  })

  test('缺少数据时显示破折号', () => {
    expect([formatPrice(null, 0), formatSigned(null, 0), formatRate(null)]).toEqual(['—', '—', '—'])
  })

  test('按东京时间显示', () => {
    const time = Date.parse('2026-12-01T00:05:00+09:00')
    expect(formatTime(time, '1d')).toBe('2026-12-01')
    expect(formatTime(time, '5m')).toBe('2026-12-01 00:05')
    expect([isIntraday('timeline'), isIntraday('1w')]).toEqual([true, false])
  })
})

describe('信息面板', () => {
  test('包含规定的全部项目', () => {
    const info = barInfoAt([bar(1, 100), bar(2, 95)], 1, [{ effectiveFrom: '2026-01-01', shares: 123450 }])
    const rows = infoRows(info!, { period: '1d', precision: 0, messages: MESSAGES.zh })
    expect(rows.map((row) => [row.label, row.value])).toEqual([
      ['时间', '2026-12-02'], ['开盘', '100'], ['最高', '120'], ['最低', '90'], ['收盘', '95'],
      ['涨跌', '−5 (−5.00%)'], ['振幅', '30.00%'], ['成交量', '12,345'], ['换手率', '10.00%'],
      ['MA5', '—'], ['MA10', '—'], ['MA20', '—'], ['MA60', '—'],
    ])
    expect(rows[4]?.direction).toBe('down')
  })

  test('面板在光标的另一侧', () => {
    expect(panelSide(10, 300)).toBe('right')
    expect(panelSide(290, 300)).toBe('left')
  })
})

describe('配色', () => {
  test('三套配色的涨跌方向', () => {
    const [redBlue, redGreen, greenRed] = (['red-blue', 'red-green', 'green-red'] as const).map((s) => paletteFor(s, 'light'))
    expect(redBlue?.up).toBe(redGreen?.up)
    expect(greenRed?.up).toBe(redGreen?.down)
    expect(greenRed?.down).toBe(redGreen?.up)
  })

  test('分时使用折线，其余使用蜡烛', () => {
    const palette = paletteFor('red-blue', 'dark')
    expect(chartStyles(palette, true).candle?.type).toBe('area')
    expect(chartStyles(palette, false).candle?.type).toBe('candle_solid')
  })
})
