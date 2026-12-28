import {
  barEnd, barIndexForSpan, ichimokuShift, lastIndexAtOrBefore, MA_PERIODS, type DrawingPoint, type IchimokuParams, type MainIndicator, type MarginBalance, type PeriodId, type SubIndicator, type SymbolMeta, type Bar,
} from '@kabu-chart/core'
import type { PriceLimits } from '@kabu-chart/rules-jp'
import { dispose, init, type Chart, type Crosshair, type DataLoader, type KLineData, type Period } from 'klinecharts'
import { LIMIT_LINE, registerChartExtensions, SCALE_PROBE, SESSION_DIVIDER, type ScaleProbeExtend } from './chart-extensions'
import type { PriceScale, TimeSpan } from './extensions'
import { isIntraday } from './format'
import { ICHIMOKU, type IchimokuExtend } from './ichimoku-indicator'
import type { MessageKey } from './i18n'
import { MARGIN, type MarginExtend } from './margin-indicator'
import { OverlayLayer, type OverlayLayerEvents } from './overlay-layer'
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
/** 一目均衡表的云伸到未来，最多让出这个比例的宽度 */
const MAX_FUTURE_RATIO = 0.3
/** 轻点：移动和时长都不超过这个范围，超过时是拖动或长按 */
const TAP = { distance: 6, duration: 350 }
/** 这段时间内还在滚动，说明图表在惯性滑动，轻点只是让它停下 */
const GLIDE_GAP = 80
/** 判断用户是否改过缩放或位置时允许的误差（像素） */
const FIT_TOLERANCE = 0.01
/** 副图高度：图表较矮时缩小，合计不超过总高度的 maxRatio，把空间留给主图 */
const SUB_PANE = { min: 40, max: 84, maxRatio: 0.4 }
const FIXED_PANE = 'kabu_sub_fixed'
/** 为显示指定时间段，最多连续加载多少页历史 */
const MAX_RANGE_PAGES = 10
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
  /** 这根 K 线的横坐标 */
  readonly x: number
}

export interface PaneTitlePosition {
  readonly slot: 0 | 1
  readonly top: number
}

export interface ChartAppearance {
  readonly palette: Palette
  readonly period: PeriodId
  readonly messages: Record<MessageKey, string>
  readonly mainIndicator: MainIndicator
  readonly ichimokuParams: IchimokuParams
  readonly ichimokuColors: readonly string[]
  readonly margin: readonly MarginBalance[]
  /** 有扩展时才通知价格刻度 */
  readonly hasExtensions: boolean
}

export interface ChartViewEvents extends OverlayLayerEvents {
  /** null 表示光标已取消 */
  readonly onCursor: (cursor: CursorPosition | null) => void
  readonly onLayout: () => void
  /** 显示或清除了其他图表传来的光标 */
  readonly onRemoteCursor: (span: TimeSpan | null) => void
  /** 可见范围改变；由 showRange 引起的不通知 */
  readonly onVisibleRange: () => void
  /** 返回 false 时，这次轻点另有用途（例如关闭菜单） */
  readonly canTap: () => boolean
  readonly onTap: (price: number) => void
  readonly onScale: (scale: PriceScale) => void
  readonly onIndicatorError: (name: string, error: unknown) => void
  /** 光标处按下 Enter */
  readonly onPick: (point: DrawingPoint) => void
}

/** 唯一直接操作 KLineChart 的类。 */
export class ChartView {
  readonly #chart: Chart
  readonly #surface: HTMLElement
  readonly #abort = new AbortController()
  readonly overlays: OverlayLayer
  #appearance: ChartAppearance | null = null
  #subIndicators: [SubIndicator | null, SubIndicator | null] = [null, null]
  #cursor: { x: number; y: number } | null = null
  #cursorEvents = 0
  #isTimeline = false
  #period: PeriodId = '1d'
  #remoteCursor: TimeSpan | null = null
  /** 历史加载后还要继续对齐的范围 */
  #wantedRange: { readonly range: TimeSpan; readonly pagesLeft: number } | null = null
  #isShowingRange = false
  #lastMoveAt = -Infinity
  /** 程序自己滚动图表，不是用户滑动 */
  #isOwnScroll = false
  #fitted: { readonly width: number; readonly barSpace: number } | null = null
  #lastPriceColor: string | null = null
  #indicatorIds: [string | null, string | null] = [null, null]
  #hasFixedPane = false
  #subPaneHeight: number | null = null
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
    this.overlays = new OverlayLayer(chart, events)
    this.#listen()
  }

  get width(): number { return this.container.clientWidth }
  get bars(): KLineData[] { return this.#chart.getDataList() }

  setLoader(loader: DataLoader): void { this.#chart.setDataLoader(loader) }

  setSymbol(symbol: SymbolMeta): void {
    this.reset()
    this.#chart.setSymbol({ ticker: symbol.code, pricePrecision: symbol.pricePrecision, volumePrecision: 0 })
  }

  setPeriod(period: PeriodId): void {
    this.reset()
    this.#period = period
    this.#isTimeline = period === 'timeline'
    this.#fitted = null
    this.#chart.setPeriod(CHART_PERIODS[period])
  }

  /** 首页加载后设置初始缩放：分时显示完整一天，其余使用默认宽度。 */
  fitInitialRange(): void {
    const width = this.#candleWidth
    const barSpace = this.#isTimeline ? Math.max(BAR_SPACE.min, (width - RIGHT_OFFSET) / MINUTES_PER_DAY) : DEFAULT_BAR_SPACE
    this.#chart.setBarSpace(barSpace)
    this.#fitted = { width, barSpace }
    this.#limitBlank()
    this.#chart.setOffsetRightDistance(this.#rightOffset(barSpace))
  }

  /**
   * 不让缩小或拖动在两侧留下大片空白。
   * 缩小到已加载的 K 线刚好铺满为止，有更早的历史时会自动补充，之后可以继续缩小。K 线很少时保持默认宽度，靠右显示。
   */
  #limitBlank(): void {
    const count = this.bars.length
    if (!this.#fitted || count === 0) return
    const smallest = Math.max(BAR_SPACE.min, Math.min(this.#fitted.barSpace, this.#fillingBarSpace(count)))
    const isFilled = this.#chart.getBarSpace().bar <= smallest
    if (isFilled) this.#chart.setBarSpace(smallest)
    const offset = this.#rightOffset(this.#chart.getBarSpace().bar)
    this.#chart.setMaxOffsetLeftDistance(0)
    this.#chart.setMaxOffsetRightDistance(offset)
    const isAllShown = isFilled && smallest > BAR_SPACE.min
    if (isAllShown || this.#chart.getOffsetRightDistance() > offset) this.#chart.setOffsetRightDistance(offset)
  }

  /** 宽度改变后重新显示分时全天。用户缩放或拖动过时，只避免留下空白。 */
  refitAfterResize(): void {
    this.#fitSubPanes()
    const fitted = this.#fitted
    if (!fitted || this.#candleWidth === fitted.width) return
    const isUntouched =
      Math.abs(this.#chart.getBarSpace().bar - fitted.barSpace) < FIT_TOLERANCE &&
      Math.abs(this.#chart.getOffsetRightDistance() - RIGHT_OFFSET) < FIT_TOLERANCE
    if (this.#isTimeline && isUntouched) this.fitInitialRange()
    else this.#limitBlank()
  }

  /** 最新价标签与页头报价使用同一颜色，都相对基準値段判断。 */
  setLastPriceColor(color: string): void {
    if (color === this.#lastPriceColor) return
    this.#lastPriceColor = color
    this.#chart.setStyles({ candle: { priceMark: { last: { upColor: color, downColor: color, noChangeColor: color } } } })
  }

  focus(): void { this.#surface.focus() }

  setLabel(label: string): void {
    this.#surface.setAttribute('role', 'application')
    this.#surface.setAttribute('aria-label', label)
  }

  applyStyle(appearance: ChartAppearance): void {
    const { palette, period } = appearance
    const isMainChanged = this.#appearance !== null && this.#appearance.mainIndicator !== appearance.mainIndicator
    this.#appearance = appearance
    this.#chart.setStyles(chartStyles(palette, this.#isTimeline))
    this.#lastPriceColor = null
    this.#chart.removeIndicator({ paneId: CANDLE_PANE })
    if (!this.#isTimeline) this.#createMainIndicator(appearance)
    // 查看历史时右侧没有空白，此时改留白会跳回最新
    const isAtLatest = this.#chart.getOffsetRightDistance() > 0
    if (isMainChanged) this.#limitBlank()
    if (isMainChanged && isAtLatest && !this.#isTimeline) this.#chart.setOffsetRightDistance(this.#rightOffset(this.#chart.getBarSpace().bar))
    if (isIntraday(period)) {
      this.#chart.createIndicator({ name: SESSION_DIVIDER, paneId: CANDLE_PANE, extendData: { color: palette.muted } }, true)
    }
    if (appearance.hasExtensions) {
      const extendData: ScaleProbeExtend = {
        onDraw: (scale) => this.events.onScale(scale),
        onError: (error) => this.events.onIndicatorError(SCALE_PROBE, error),
      }
      this.#chart.createIndicator({ name: SCALE_PROBE, paneId: CANDLE_PANE, extendData }, true)
    }
    // 信用残的图例和颜色由 extendData 决定，需要重建
    this.#subIndicators.forEach((name, slot) => { if (name === 'MARGIN') this.setSubIndicator(slot as 0 | 1, name) })
  }

  #createMainIndicator({ mainIndicator, ichimokuParams, ichimokuColors, messages, palette }: ChartAppearance): void {
    if (mainIndicator === 'MA') {
      this.#chart.createIndicator({ name: 'MA', paneId: CANDLE_PANE, calcParams: [...MA_PERIODS] }, true)
      return
    }
    const extendData: IchimokuExtend = {
      labels: {
        tenkan: messages['ichimoku.tenkan'], kijun: messages['ichimoku.kijun'],
        senkouA: messages['ichimoku.senkouA'], senkouB: messages['ichimoku.senkouB'], chikou: messages['ichimoku.chikou'],
      },
      failedLabel: messages['indicator.failed'],
      cloud: { rising: palette.up, falling: palette.down },
      onError: (error) => this.events.onIndicatorError(mainIndicator, error),
    }
    this.#chart.createIndicator({
      name: ICHIMOKU, paneId: CANDLE_PANE, calcParams: [...ichimokuParams], extendData,
      styles: { lines: ichimokuColors.map((color) => ({ color, size: 1, style: 'solid' as const, smooth: false, dashedValue: [2, 2] })) },
    }, true)
  }

  /** 一目均衡表的云伸到未来的 K 线数 */
  get #futureCount(): number {
    return !this.#isTimeline && this.#appearance?.mainIndicator === 'ICHIMOKU' ? ichimokuShift(this.#appearance.ichimokuParams) : 0
  }

  #rightOffset(barSpace: number): number {
    return RIGHT_OFFSET + Math.min(this.#futureCount * barSpace, this.#candleWidth * MAX_FUTURE_RATIO)
  }

  /** 全部 K 线加上右侧留白刚好铺满时的宽度 */
  #fillingBarSpace(count: number): number {
    const width = this.#candleWidth - RIGHT_OFFSET
    return Math.max(width / (count + this.#futureCount), (width - this.#candleWidth * MAX_FUTURE_RATIO) / count)
  }

  #marginOptions() {
    const appearance = this.#appearance
    if (!appearance) return { name: MARGIN }
    const { messages, palette, margin, period } = appearance
    const extendData: MarginExtend = {
      history: margin, period,
      labels: {
        long: messages['margin.long'], short: messages['margin.short'], ratio: messages['margin.ratio'], date: messages['margin.date'],
        empty: messages['status.empty'], failed: messages['indicator.failed'],
      },
      colors: { long: palette.up, short: palette.down, text: palette.muted },
      onError: (error) => this.events.onIndicatorError('MARGIN', error),
    }
    return { name: MARGIN, extendData }
  }

  setLimits(limits: PriceLimits | null, labels: { readonly upper: string; readonly lower: string }, palette: Palette): void {
    this.#chart.removeOverlay({ groupId: LIMIT_GROUP })
    if (!limits) return
    this.#chart.createOverlay([
      { name: LIMIT_LINE, groupId: LIMIT_GROUP, points: [{ value: limits.upper }], extendData: { label: labels.upper, color: palette.up } },
      { name: LIMIT_LINE, groupId: LIMIT_GROUP, points: [{ value: limits.lower }], extendData: { label: labels.lower, color: palette.down } },
    ])
  }

  /** 必须在第一次 applyStyle 之后调用。 */
  setSubIndicator(slot: 0 | 1, name: SubIndicator | null): void {
    if (!name) {
      this.#removeSubIndicator(slot)
      return
    }
    const paneId = this.#paneIds[slot]
    const previous = this.#indicatorIds[slot]
    this.#subIndicators[slot] = name
    const calcParams = SUB_PARAMS[name]
    const options = name === 'MARGIN' ? this.#marginOptions() : { name, ...(calcParams ? { calcParams } : {}) }
    // 先加后删，避免面板被移除后重建而闪烁
    this.#indicatorIds[slot] = this.#chart.createIndicator({ ...options, paneId }, true)
    if (previous) this.#chart.removeIndicator({ id: previous })
    if (!previous) this.#fitSubPanes(true)
    this.#chart.overrideYAxis({ paneId, gap: SUB_PANE_GAP })
    this.events.onLayout()
  }

  /** 副图里没有指标后，KLineChart 会移除这个副图。 */
  #removeSubIndicator(slot: 0 | 1): void {
    const id = this.#indicatorIds[slot]
    if (!id) return
    this.#subIndicators[slot] = null
    this.#indicatorIds[slot] = null
    this.#chart.removeIndicator({ id })
    this.#fitSubPanes()
    this.events.onLayout()
  }

  /** 在两个可切换副图之外，再加一个固定副图。 */
  addFixedIndicator(name: SubIndicator): void {
    const paneId = FIXED_PANE
    this.#hasFixedPane = true
    this.#chart.createIndicator({ name, paneId }, true)
    this.#fitSubPanes(true)
    this.#chart.overrideYAxis({ paneId, gap: SUB_PANE_GAP })
  }

  /** 应有的高度没变时不改，保留用户拖动过的高度。 */
  #fitSubPanes(isForced = false): void {
    const ids = [...this.#paneIds.filter((_, slot) => this.#indicatorIds[slot]), ...(this.#hasFixedPane ? [FIXED_PANE] : [])]
    if (ids.length === 0 || this.container.clientHeight === 0) return
    const share = Math.floor(this.container.clientHeight * SUB_PANE.maxRatio / ids.length)
    const height = Math.min(SUB_PANE.max, Math.max(SUB_PANE.min, share))
    if (!isForced && height === this.#subPaneHeight) return
    this.#subPaneHeight = height
    for (const id of ids) this.#chart.setPaneOptions({ id, height })
    // KLineChart 在微任务里排版，排完才有新的位置
    queueMicrotask(() => { if (!this.#abort.signal.aborted) this.events.onLayout() })
  }

  paneTitlePositions(): PaneTitlePosition[] {
    return ([0, 1] as const).flatMap((slot) => {
      const size = this.#chart.getSize(this.#paneIds[slot], 'main')
      return size ? [{ slot, top: size.top }] : []
    })
  }

  refreshCursor(): void {
    if (this.#cursor) this.#emitCursor(this.#cursor.x)
    // 此时纵轴还没按新范围计算，下一帧再画，否则横线对应的价格不对
    else if (this.#remoteCursor) requestAnimationFrame(() => { if (this.#remoteCursor && !this.#abort.signal.aborted) this.#drawRemoteCursor() })
  }

  /** 换品种或周期时，清除光标和还没对齐完的时间范围。 */
  reset(): void {
    this.#wantedRange = null
    this.clearCursor()
    this.setRemoteCursor(null)
  }

  clearCursor(): void {
    if (!this.#cursor) return
    this.#cursor = null
    this.#chart.executeAction('onCrosshairChange', null as unknown as Crosshair)
    this.events.onCursor(null)
  }

  /** 中心在屏幕内的 K 线。KLineChart 的可见范围多算边缘一根，来回同步会越来越宽。 */
  get visibleRange(): TimeSpan | null {
    const { from, to } = this.#chart.getVisibleRange()
    const width = this.#candleWidth
    const isInside = (index: number): boolean => {
      const { x } = this.#chart.convertToPixel({ dataIndex: index }, { paneId: CANDLE_PANE }) as { x?: number }
      return x !== undefined && x >= 0 && x <= width
    }
    let start = Math.max(0, from)
    let end = Math.min(this.bars.length, to) - 1
    while (start < end && !isInside(start)) start += 1
    while (end > start && !isInside(end)) end -= 1
    const first = this.bars[start]
    const last = this.bars[end]
    return first && last ? { start: first.timestamp, end: barEnd(last.timestamp, this.#period) } : null
  }

  /** 按时间对应显示一段范围。历史不够时继续加载，直到覆盖起点或达到上限。 */
  showRange(range: TimeSpan): void {
    this.#alignRange(range, MAX_RANGE_PAGES)
  }

  /** 补充历史后调用 */
  continueRange(): void {
    const wanted = this.#wantedRange
    if (wanted) this.#alignRange(wanted.range, wanted.pagesLeft - 1)
  }

  #alignRange(range: TimeSpan, pagesLeft: number): void {
    const bars = this.bars as Bar[]
    if (bars.length === 0) return
    const isCovered = bars[0]!.timestamp <= range.start
    this.#wantedRange = isCovered || pagesLeft <= 0 ? null : { range, pagesLeft }
    const first = Math.max(0, lastIndexAtOrBefore(bars, range.start))
    const last = Math.max(first, lastIndexAtOrBefore(bars, range.end - 1))
    const isAtLatest = last === bars.length - 1
    const offset = isAtLatest ? RIGHT_OFFSET : 0
    const ideal = (this.#candleWidth - offset) / (last - first + 1)
    const barSpace = Math.min(BAR_SPACE.max, Math.max(BAR_SPACE.min, ideal))
    this.#isShowingRange = true
    try {
      this.#chart.setBarSpace(barSpace)
      this.#chart.setOffsetRightDistance(offset)
      if (!isAtLatest) this.#scrollBy((bars.length - 1 - last) * barSpace)
    } finally {
      this.#isShowingRange = false
    }
  }

  /** 其他图表传来的光标：只显示十字线。 */
  setRemoteCursor(span: TimeSpan | null): void {
    // 由 onRemoteCursor 一并通知，不当成用户取消了光标
    if (span) this.#cursor = null
    if (!span && !this.#remoteCursor) return
    this.#remoteCursor = span
    this.#drawRemoteCursor()
    this.events.onRemoteCursor(span)
  }

  #drawRemoteCursor(): void {
    const index = this.#remoteCursor ? barIndexForSpan(this.bars as Bar[], this.#remoteCursor, this.#period) : null
    const { from, to } = this.#chart.getVisibleRange()
    const bar = index !== null && index >= from && index < to ? this.bars[index] : undefined
    const point = bar
      ? this.#chart.convertToPixel({ dataIndex: index!, value: bar.close }, { paneId: CANDLE_PANE }) as { x?: number; y?: number }
      : null
    this.#chart.executeAction('onCrosshairChange', (point?.x === undefined || point.y === undefined
      ? null : { x: point.x, y: point.y, paneId: CANDLE_PANE }) as unknown as Crosshair)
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
      this.#remoteCursor = null
      this.#cursor = { x, y }
      this.#emitCursor(x)
    })
    // 每移动一个像素都会触发，直到惯性滑动停下。改变尺寸和收到新 K 线不会触发
    this.#chart.subscribeAction('onScroll', () => { if (!this.#isOwnScroll) this.#lastMoveAt = performance.now() })
    this.#chart.subscribeAction('onZoom', () => this.#limitBlank())
    this.#chart.subscribeAction('onVisibleRangeChange', () => {
      this.refreshCursor()
      if (!this.#isShowingRange && !this.#wantedRange) this.events.onVisibleRange()
    })
    // 用户自己操作后，不再自动对齐到之前要求的范围
    for (const type of ['pointerdown', 'wheel', 'keydown'] as const) {
      this.#surface.addEventListener(type, () => { this.#wantedRange = null }, { signal, passive: true, capture: true })
    }
    this.#detectTap(signal)
    this.#chart.subscribeAction('onPaneDrag', () => this.events.onLayout())
    // KLineChart 取消光标时不发事件，下面两处负责补上
    this.#surface.addEventListener('mouseleave', () => this.clearCursor(), { signal })
    this.#detectTouchCancel(signal)
    this.#surface.addEventListener('keydown', (event) => this.#onKey(event), { signal })
  }

  /** 用 pointer 事件，因为 KLineChart 会阻止触摸产生 click。 */
  #detectTap(signal: AbortSignal): void {
    let start: { readonly x: number; readonly y: number; readonly time: number; readonly hasSelection: boolean } | null = null
    this.#surface.addEventListener('pointerdown', ({ clientX: x, clientY: y, isPrimary, button }) => {
      // 画线和选区间的点击由图层处理
      const time = performance.now()
      const isFree = this.overlays.pending === null && this.events.canTap() && time - this.#lastMoveAt > GLIDE_GAP
      start = isPrimary && button === 0 && isFree ? { x, y, time, hasSelection: this.overlays.hasSelection } : null
    }, { signal, capture: true, passive: true })
    this.#surface.addEventListener('pointercancel', () => { start = null }, { signal })
    this.#surface.addEventListener('pointerup', ({ clientX, clientY }) => {
      const from = start
      start = null
      if (!from || performance.now() - from.time > TAP.duration) return
      if (Math.hypot(clientX - from.x, clientY - from.y) > TAP.distance) return
      const box = this.#surface.getBoundingClientRect()
      const [x, y] = [from.x - box.left, from.y - box.top]
      const size = this.#chart.getSize(CANDLE_PANE, 'main')
      if (!size || x > size.width || y > size.height) return
      const [point] = this.#chart.convertFromPixel([{ x, y }], { paneId: CANDLE_PANE }) as Array<{ value?: number }>
      const price = point?.value
      if (price === undefined) return
      // KLineChart 在这之后才通知点中了画线或买卖点，那样的点击不用来选价格
      const clicks = this.overlays.clicks
      setTimeout(() => {
        if (signal.aborted || this.overlays.clicks !== clicks) return
        // 有选中的画线时，点空白处只取消选中
        if (from.hasSelection) this.overlays.deselect()
        else this.events.onTap(price)
      })
    }, { signal })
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
    if (index === null) return
    // 光标在空白处时取最近一根 K 线的位置，信息面板据此避开它
    const bar = this.#chart.convertToPixel({ dataIndex: index }, { paneId: CANDLE_PANE }) as { x?: number }
    this.events.onCursor({ index, x: bar.x ?? x })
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
      Enter: () => this.#pick(),
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  #pick(): void {
    const index = this.#cursor ? this.#indexAt(this.#cursor.x) : null
    const bar = index === null ? undefined : this.bars[index]
    if (bar) this.events.onPick({ timestamp: bar.timestamp, value: bar.close })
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
    this.#remoteCursor = null
    this.#chart.executeAction('onCrosshairChange', { x: point.x, y: point.y, paneId: CANDLE_PANE })
    this.#emitCursor(point.x)
  }

  #scrollBy(distance: number): void {
    this.#isOwnScroll = true
    try { this.#chart.scrollByDistance(distance) } finally { this.#isOwnScroll = false }
  }

  #scrollIntoView(index: number): void {
    const { realFrom, realTo } = this.#chart.getVisibleRange()
    const barWidth = this.#chart.getBarSpace().bar
    if (index <= realFrom + 1) this.#scrollBy((realFrom + 2 - index) * barWidth)
    else if (index >= realTo - 1) this.#scrollBy(-(index - realTo + 2) * barWidth)
  }
}
