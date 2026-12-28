import type { ColorScheme, Theme } from '@kabu-chart/core'
import type { DeepPartial, Styles } from 'klinecharts'

export interface Palette {
  readonly up: string
  readonly down: string
  readonly flat: string
  readonly text: string
  readonly muted: string
  readonly line: string
  readonly surface: string
  /** 画线和区间 */
  readonly accent: string
}

const HUES = {
  light: { red: '#d3222a', blue: '#1763c6', green: '#0a7d4b' },
  dark: { red: '#ff6b6b', blue: '#6ba8ff', green: '#3ecf8e' },
} as const

const SURFACES = {
  light: { flat: '#5c6470', text: '#1b2028', muted: '#5c6470', line: '#e3e6ea', surface: '#ffffff', accent: '#0b7285' },
  dark: { flat: '#a3acb9', text: '#eef1f5', muted: '#a3acb9', line: '#2b323c', surface: '#12161c', accent: '#4dd0e1' },
} as const

export function paletteFor(scheme: ColorScheme, theme: Theme): Palette {
  const { red, blue, green } = HUES[theme]
  const direction = {
    'red-blue': { up: red, down: blue },
    'red-green': { up: red, down: green },
    'green-red': { up: green, down: red },
  }[scheme]
  return { ...SURFACES[theme], ...direction }
}

/** 一目均衡表五条线的颜色，顺序为转换、基准、先行 1、先行 2、迟行 */
export const ICHIMOKU_COLORS: Record<Theme, readonly string[]> = {
  light: ['#b35c00', '#5b3fd1', '#0a7d4b', '#a8326e', '#5c6470'],
  dark: ['#ffb454', '#a99bff', '#3ecf8e', '#ff8ac0', '#a3acb9'],
}

/** 副图标题由我们的按钮代替，图例要让出按钮宽度。 */
const TITLE_BUTTON_WIDTH = 72

export function chartStyles(palette: Palette, isTimeline: boolean): DeepPartial<Styles> {
  const { up, down, flat, text, muted, line, surface, accent } = palette
  const candle = { upColor: up, downColor: down, noChangeColor: flat }
  const axis = { axisLine: { color: line }, tickLine: { color: line }, tickText: { color: muted } }
  const crosshair = { line: { color: muted }, text: { color: surface, backgroundColor: text, borderColor: text } }
  return {
    grid: { horizontal: { color: line }, vertical: { color: line } },
    candle: {
      type: isTimeline ? 'area' : 'candle_solid',
      bar: {
        ...candle,
        upBorderColor: up, downBorderColor: down, noChangeBorderColor: flat,
        upWickColor: up, downWickColor: down, noChangeWickColor: flat,
      },
      area: { lineColor: text, lineSize: 1.5, backgroundColor: 'transparent', point: { show: false } },
      priceMark: { high: { color: text }, low: { color: text }, last: candle },
      tooltip: { showRule: 'none' },
    },
    indicator: {
      ohlc: candle,
      bars: [candle],
      tooltip: {
        offsetLeft: TITLE_BUTTON_WIDTH,
        title: { show: false },
        legend: { color: muted, size: 10 },
      },
    },
    xAxis: axis,
    yAxis: axis,
    separator: { color: line },
    crosshair: { horizontal: crosshair, vertical: crosshair },
    overlay: {
      line: { color: accent },
      point: { color: accent, borderColor: accent, activeColor: accent, activeBorderColor: accent },
      text: { color: surface, backgroundColor: accent, borderColor: accent },
    },
  }
}
