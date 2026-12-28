import { MA_PERIODS, type PeriodId, type SubIndicator, type SymbolMeta } from '@kabu-chart/core'
import type { PriceLimits } from '@kabu-chart/rules-jp'
import { dispose, init, type Chart, type Crosshair, type DataLoader, type KLineData, type Period } from 'klinecharts'
import { LIMIT_LINE, registerChartExtensions, SESSION_DIVIDER } from './chart-extensions'
import { isIntraday } from './format'
import { chartStyles, type Palette } from './theme'

const CANDLE_PANE = 'candle_pane'
const LIMIT_GROUP = 'kabu-limits'
const ZOOM_RATIO = 1.15
/** 下限保证 280px 宽时仍能显示分时全天 */
const BAR_SPACE = { min: 0.5, max: 48 }
const DEFAULT_BAR_SPACE = 8
/** 东证一天的分钟数：上午 150，下午 180 */
const MINUTES_PER_DAY = 330
const RIGHT_OFFSET = 12
/** 判断用户是否改过缩放或位置时允许的误差（像素） */
const FIT_TOLERANCE = 0.01
const SUB_PANE_HEIGHT = 84
/** 副图顶部留给图例的比例，避免文字压住图形 */
const SUB_PANE_GAP = { top: 0.32, bottom: 0.04 }
/** 减少图例数量，保证手机上不换行 */
const SUB_PARAMS: Partial<Record<SubIndicator, number[]>> = { VOL: [5, 10] }

const CHART_PERIODS: Record<PeriodId, Period> = {
  timeline: { type: 'minute', span: 1 }, '1m': { type: 'minute', span: 1 }, '5m': { type: 'minute', span: 5 },
  '15m': { type: 'minute', span: 15 }, '60m': { type: 'minute', span: 60 },
  '1d': { type: 'day', span: 1 }, '1w': { type: 'week', span: 1 }, '1M': { type: 'month', span: 1 },
}

export interface CursorPosition {
  readonly index: number
  readonly x: number
}

export interface PaneTitlePosition {
  readonly slot: 0 | 1
  readonly top: number
}

export interface ChartViewEvents {
  /** null 表示光标已取消 */
  readonly onCursor: (cursor: CursorPosition | null) => void
  readonly onLayout: () => void
}

/** 唯一直接操作 KLineChart 的类。 */
export class ChartView {
  readonly #chart: Chart
  readonly #surface: HTMLElement
  readonly #abort = new AbortController()
  #cursor: { x: number; y: number } | null = null
  #cursorEvents = 0
  #isTimeline = false
  #fitted: { readonly width: number; readonly barSpace: number } | null = null
  #lastPriceColor: string | null = null
  #indicatorIds: [string | null, string | null] = [null, null]
  #paneIds: [string, string] = ['kabu_sub_0', 'kabu_sub_1']

  constructor(private readonly container: HTMLElement, private readonly events: ChartViewEvents) {
    registerChartExtensions()
    const chart = init(container, {
      timezone: 'Asia/Tokyo',
      hotkey: { enabled: false },
      layout: { barSpaceLimit: BAR_SPACE },
    })
    const surface = chart?.getDom()
    if (!chart || !surface) throw new Error('无法创建图表')
    this.#chart = chart
    this.#surface = surface
    surface.tabIndex = 0
    // KLineChart 用内联样式去掉了焦点框，由 .canvas 的样式代替
    this.#listen()
  }

  get width(): number { return this.container.clientWidth }
  get bars(): KLineData[] { return this.#chart.getDataList() }

  setLoader(loader: DataLoader): void { this.#chart.setDataLoader(loader) }

  setSymbol(symbol: SymbolMeta): void {
    this.clearCursor()
    this.#chart.setSymbol({ ticker: symbol.code, pricePrecision: symbol.pricePrecision, volumePrecision: 0 })
  }

  setPeriod(period: PeriodId): void {
    this.clearCursor()
    this.#isTimeline = period === 'timeline'
    this.#fitted = null
    this.#chart.setPeriod(CHART_PERIODS[period])
  }

  /** 首页加载后设置初始缩放：分时显示完整一天，其余使用默认宽度。 */
  fitInitialRange(): void {
    const width = this.#candleWidth
    const barSpace = this.#isTimeline ? Math.max(BAR_SPACE.min, (width - RIGHT_OFFSET) / MINUTES_PER_DAY) : DEFAULT_BAR_SPACE
    this.#chart.setBarSpace(barSpace)
    this.#chart.setOffsetRightDistance(RIGHT_OFFSET)
    this.#fitted = { width, barSpace }
  }

  /** 宽度改变后重新显示分时全天。用户缩放或拖动过时不改动。 */
  refitAfterResize(): void {
    const fitted = this.#fitted
    if (!this.#isTimeline || !fitted || this.#candleWidth === fitted.width) return
    const isUntouched =
      Math.abs(this.#chart.getBarSpace().bar - fitted.barSpace) < FIT_TOLERANCE &&
      Math.abs(this.#chart.getOffsetRightDistance() - RIGHT_OFFSET) < FIT_TOLERANCE
    if (isUntouched) this.fitInitialRange()
  }

  /** 最新价标签与页头报价使用同一颜色，都相对基準値段判断。 */
  setLastPriceColor(color: string): void {
    if (color === this.#lastPriceColor) return
    this.#lastPriceColor = color
    this.#chart.setStyles({ candle: { priceMark: { last: { upColor: color, downColor: color, noChangeColor: color } } } })
  }

  setLabel(label: string): void {
    this.#surface.setAttribute('role', 'application')
    this.#surface.setAttribute('aria-label', label)
  }

  applyStyle(palette: Palette, period: PeriodId): void {
    this.#chart.setStyles(chartStyles(palette, this.#isTimeline))
    this.#lastPriceColor = null
    this.#chart.removeIndicator({ paneId: CANDLE_PANE })
    if (!this.#isTimeline) {
      this.#chart.createIndicator({ name: 'MA', paneId: CANDLE_PANE, calcParams: [...MA_PERIODS] }, true)
    }
    if (isIntraday(period)) {
      this.#chart.createIndicator({ name: SESSION_DIVIDER, paneId: CANDLE_PANE, extendData: { color: palette.muted } }, true)
    }
  }

  setLimits(limits: PriceLimits | null, labels: { readonly upper: string; readonly lower: string }, palette: Palette): void {
    this.#chart.removeOverlay({ groupId: LIMIT_GROUP })
    if (!limits) return
    this.#chart.createOverlay([
      { name: LIMIT_LINE, groupId: LIMIT_GROUP, points: [{ value: limits.upper }], extendData: { label: labels.upper, color: palette.up } },
      { name: LIMIT_LINE, groupId: LIMIT_GROUP, points: [{ value: limits.lower }], extendData: { label: labels.lower, color: palette.down } },
    ])
  }

  setSubIndicator(slot: 0 | 1, name: SubIndicator): void {
    const paneId = this.#paneIds[slot]
    const previous = this.#indicatorIds[slot]
    const calcParams = SUB_PARAMS[name]
    // 先加后删，避免面板被移除后重建而闪烁
    this.#indicatorIds[slot] = this.#chart.createIndicator({ name, paneId, ...(calcParams ? { calcParams } : {}) }, true)
    if (previous) this.#chart.removeIndicator({ id: previous })
    this.#chart.setPaneOptions({ id: paneId, height: SUB_PANE_HEIGHT })
    this.#chart.overrideYAxis({ paneId, gap: SUB_PANE_GAP })
    this.events.onLayout()
  }

  /** 在两个可切换副图之外，再加一个固定副图。 */
  addFixedIndicator(name: SubIndicator): void {
    const paneId = 'kabu_sub_fixed'
    this.#chart.createIndicator({ name, paneId }, true)
    this.#chart.setPaneOptions({ id: paneId, height: SUB_PANE_HEIGHT })
    this.#chart.overrideYAxis({ paneId, gap: SUB_PANE_GAP })
  }

  paneTitlePositions(): PaneTitlePosition[] {
    return ([0, 1] as const).flatMap((slot) => {
      const size = this.#chart.getSize(this.#paneIds[slot], 'main')
      return size ? [{ slot, top: size.top }] : []
    })
  }

  refreshCursor(): void {
    if (this.#cursor) this.#emitCursor(this.#cursor.x)
  }

  clearCursor(): void {
    if (!this.#cursor) return
    this.#cursor = null
    this.#chart.executeAction('onCrosshairChange', null as unknown as Crosshair)
    this.events.onCursor(null)
  }

  destroy(): void {
    this.#abort.abort()
    dispose(this.container)
  }

  get #candleWidth(): number { return this.#chart.getSize(CANDLE_PANE, 'main')?.width ?? this.width }

  #listen(): void {
    const { signal } = this.#abort
    this.#chart.subscribeAction('onCrosshairChange', (data) => {
      const { x, y } = (data ?? {}) as Partial<Crosshair>
      if (x === undefined || y === undefined) return
      this.#cursorEvents += 1
      this.#cursor = { x, y }
      this.#emitCursor(x)
    })
    this.#chart.subscribeAction('onVisibleRangeChange', () => this.refreshCursor())
    this.#chart.subscribeAction('onPaneDrag', () => this.events.onLayout())
    // KLineChart 取消光标时不发事件，下面两处负责补上
    this.#surface.addEventListener('mouseleave', () => this.clearCursor(), { signal })
    this.#detectTouchCancel(signal)
    this.#surface.addEventListener('keydown', (event) => this.#onKey(event), { signal })
  }

  /** 点空白处时，KLineChart 在 touchstart 内取消光标。前后事件计数不变即为已取消。 */
  #detectTouchCancel(signal: AbortSignal): void {
    let before = 0
    this.container.addEventListener('touchstart', () => { before = this.#cursorEvents }, { capture: true, passive: true, signal })
    this.container.addEventListener('touchstart', (event) => {
      const touch = event.touches[0]
      if (!this.#cursor || !touch || this.#cursorEvents !== before) return
      const box = this.#surface.getBoundingClientRect()
      const isSamePoint =
        Math.abs(touch.clientX - box.left - this.#cursor.x) < 1 && Math.abs(touch.clientY - box.top - this.#cursor.y) < 1
      if (!isSamePoint) this.clearCursor()
    }, { passive: true, signal })
  }

  #emitCursor(x: number): void {
    const index = this.#indexAt(x)
    if (index !== null) this.events.onCursor({ index, x })
  }

  #indexAt(x: number): number | null {
    const point = this.#chart.convertFromPixel([{ x }], { paneId: CANDLE_PANE }) as Array<{ dataIndex?: number }>
    const index = point[0]?.dataIndex
    const last = this.bars.length - 1
    return index === undefined || last < 0 ? null : Math.min(last, Math.max(0, index))
  }

  #onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const actions: Record<string, () => void> = {
      ArrowLeft: () => this.#moveCursor(-1),
      ArrowRight: () => this.#moveCursor(1),
      ArrowUp: () => this.#zoom(ZOOM_RATIO),
      ArrowDown: () => this.#zoom(1 / ZOOM_RATIO),
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  #zoom(ratio: number): void {
    this.#chart.zoomAtCoordinate(ratio)
  }

  #moveCursor(step: -1 | 1): void {
    const last = this.bars.length - 1
    if (last < 0) return
    const current = this.#cursor ? this.#indexAt(this.#cursor.x) : null
    const index = current === null ? last : Math.min(last, Math.max(0, current + step))
    this.#scrollIntoView(index)
    const close = this.bars[index]?.close
    const point = this.#chart.convertToPixel({ dataIndex: index, value: close }, { paneId: CANDLE_PANE }) as { x?: number; y?: number }
    if (point.x === undefined || point.y === undefined) return
    this.#cursor = { x: point.x, y: point.y }
    this.#chart.executeAction('onCrosshairChange', { x: point.x, y: point.y, paneId: CANDLE_PANE })
    this.#emitCursor(point.x)
  }

  #scrollIntoView(index: number): void {
    const { realFrom, realTo } = this.#chart.getVisibleRange()
    const barWidth = this.#chart.getBarSpace().bar
    if (index <= realFrom + 1) this.#chart.scrollByDistance((realFrom + 2 - index) * barWidth)
    else if (index >= realTo - 1) this.#chart.scrollByDistance(-(index - realTo + 2) * barWidth)
  }
}
