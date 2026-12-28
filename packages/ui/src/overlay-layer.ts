import { DRAWING_POINT_COUNTS, toDrawing, type Drawing, type DrawingPoint, type DrawingTool, type TradeGroup } from '@kabu-chart/core'
import type { Chart, Overlay, OverlayEvent, Point } from 'klinecharts'
import { RANGE_OVERLAY, TAP_SIZE, TRADE_OVERLAY, type TradeMark } from './overlay-templates'

const CANDLE_PANE = 'candle_pane'
const RANGE_POINT_COUNT = 2
const DRAWING_GROUP = 'kabu-drawings'
const RANGE_GROUP = 'kabu-range'
const TRADE_GROUP = 'kabu-trades'

export interface OverlayLayerEvents {
  /** 用户新增、移动或删除了画线 */
  readonly onDrawingsChange: (drawings: readonly Drawing[]) => void
  /** 选中的画线；null 表示取消选中 */
  readonly onSelect: (id: string | null) => void
  /** 区间两端的时间；null 表示区间已删除 */
  readonly onRange: (range: { readonly start: number; readonly end: number } | null) => void
  readonly onTrade: (group: TradeGroup) => void
}

/** 画线、区间和买卖点。ChartView 之外唯一接触 KLineChart 图层的类。 */
export class OverlayLayer {
  #pending: 'drawing' | 'range' | null = null
  /** 正在画的工具；选区间时为 null */
  #tool: DrawingTool | null = null
  /** 键盘已选的点 */
  #picked: readonly DrawingPoint[] = []
  #groups: readonly TradeGroup[] = []
  /** 程序自己增删图层时不触发用户事件 */
  #isSilent = false

  constructor(private readonly chart: Chart, private readonly events: OverlayLayerEvents) {}

  get pending(): 'drawing' | 'range' | null { return this.#pending }

  startDrawing(tool: DrawingTool): void {
    this.cancel()
    this.#pending = 'drawing'
    this.#tool = tool
    this.#addDrawing(tool)
  }

  startRange(color: string): void {
    this.clearRange()
    this.#pending = 'range'
    this.#addRange(color)
  }

  /** 键盘选点。选够点数后完成当前的区间或画线。 */
  pickPoint(point: DrawingPoint, color: string): void {
    const tool = this.#tool
    if (this.#pending === null) return
    this.#picked = [...this.#picked, point]
    const picked = this.#picked
    if (picked.length < (tool ? DRAWING_POINT_COUNTS[tool] : RANGE_POINT_COUNT)) return
    this.cancel()
    if (tool) {
      this.#addDrawing(tool, picked.map((item) => ({ ...item })))
      this.#emitDrawings()
      return
    }
    this.#addRange(color, picked.map((item) => ({ ...item })))
    this.events.onRange({ start: picked[0]!.timestamp, end: picked.at(-1)!.timestamp })
  }

  /** 取消尚未完成的画线或区间。 */
  cancel(): void {
    if (this.#pending === 'range') this.clearRange()
    if (this.#pending !== 'drawing') return
    this.#finish()
    const unfinished = this.chart.getOverlays({ groupId: DRAWING_GROUP }).filter((item) => item.currentStep !== -1)
    this.#silently(() => unfinished.forEach(({ id }) => this.chart.removeOverlay({ id })))
  }

  clearRange(): void {
    this.#finish()
    this.#silently(() => this.chart.removeOverlay({ groupId: RANGE_GROUP }))
  }

  setDrawings(drawings: readonly Drawing[]): void {
    if (this.#pending === 'drawing') this.#finish()
    this.#silently(() => {
      this.chart.removeOverlay({ groupId: DRAWING_GROUP })
      drawings.forEach(({ tool, points }) => this.#addDrawing(tool, points.map((point) => ({ ...point }))))
    })
  }

  /**
   * 端点早于已加载的 K 线时，KLineChart 按自然时间推算位置，斜线会画错。
   * 这样的线先隐藏，补充历史后再显示。水平线只看价格，不受影响。
   */
  syncDrawings(): void {
    const first = this.chart.getDataList()[0]?.timestamp
    if (first === undefined) return
    for (const { id, name, points, visible } of this.chart.getOverlays({ groupId: DRAWING_GROUP })) {
      const isLocated = name === 'horizontalStraightLine' || points.every(({ timestamp = first }) => timestamp >= first)
      if (visible !== isLocated) this.chart.overrideOverlay({ id, visible: isLocated })
    }
  }

  removeDrawing(id: string): void { this.chart.removeOverlay({ id }) }

  setTrades(groups: readonly TradeGroup[], markOf: (group: TradeGroup) => TradeMark): void {
    const bars = this.chart.getDataList()
    this.#groups = groups
    this.chart.removeOverlay({ groupId: TRADE_GROUP })
    this.chart.createOverlay(groups.flatMap((group) => {
      const bar = bars[group.index]
      return bar ? [{
        name: TRADE_OVERLAY, groupId: TRADE_GROUP, lock: true, extendData: markOf(group),
        points: [{ timestamp: bar.timestamp, value: group.side === 'buy' ? bar.low : bar.high }],
        onClick: (event: OverlayEvent<unknown>) => this.#openTrade(event),
      }] : []
    }))
  }

  /** 点击区域比标记大，相邻标记会重叠，所以选横向最近的一组。 */
  #openTrade({ x, y }: OverlayEvent<unknown>): void {
    if (x === undefined || y === undefined) return
    const bars = this.chart.getDataList()
    const nearest = this.#groups
      .map((group) => {
        const bar = bars[group.index]
        const value = group.side === 'buy' ? bar?.low : bar?.high
        const point = this.chart.convertToPixel({ dataIndex: group.index, value }, { paneId: CANDLE_PANE }) as { x?: number; y?: number }
        return { group, dx: Math.abs((point.x ?? Infinity) - x), dy: Math.abs((point.y ?? Infinity) - y) }
      })
      .filter(({ dy }) => dy <= TAP_SIZE)
      .reduce<{ group: TradeGroup; dx: number; dy: number } | null>(
        (best, item) => (!best || item.dx < best.dx || (item.dx === best.dx && item.dy < best.dy) ? item : best), null)
    if (nearest) this.events.onTrade(nearest.group)
  }

  #addDrawing(tool: DrawingTool, points: Partial<Point>[] = []): void {
    this.chart.createOverlay({
      name: tool, groupId: DRAWING_GROUP, points, needDefaultXAxisFigure: false,
      // KLineChart 默认右键直接删除，容易误删
      onRightClick: (event) => event.preventDefault?.(),
      onDrawEnd: () => { this.#finish(); this.#emitDrawings() },
      onPressedMoveEnd: () => this.#emitDrawings(),
      // 画第一个点时 KLineChart 也会触发选中，此时还不能删除
      onSelected: ({ overlay }) => { if (this.#pending === null) this.events.onSelect(overlay.id) },
      onDeselected: () => this.events.onSelect(null),
      onRemoved: ({ overlay }) => {
        if (this.#isSilent) return
        this.events.onSelect(null)
        this.#emitDrawings(overlay.id)
      },
    })
  }

  #addRange(color: string, points: Partial<Point>[] = []): void {
    const emit = ({ overlay }: { overlay: Overlay }): void => {
      const [start, end] = overlay.points
      if (start?.timestamp !== undefined && end?.timestamp !== undefined) {
        this.events.onRange({ start: start.timestamp, end: end.timestamp })
      }
    }
    this.chart.createOverlay({
      name: RANGE_OVERLAY, groupId: RANGE_GROUP, points, extendData: { color },
      onRightClick: (event) => event.preventDefault?.(),
      onDrawEnd: (event) => { this.#finish(); emit(event) },
      onPressedMoving: emit,
      onRemoved: () => { if (!this.#isSilent) { this.#finish(); this.events.onRange(null) } },
    })
  }

  #finish(): void {
    this.#pending = null
    this.#tool = null
    this.#picked = []
  }

  #emitDrawings(exceptId?: string): void {
    this.events.onDrawingsChange(this.chart.getOverlays({ groupId: DRAWING_GROUP })
      .flatMap(({ id, name, points }) => (id === exceptId ? [] : toDrawing(name, points) ?? [])))
  }

  #silently(change: () => void): void {
    this.#isSilent = true
    try { change() } finally { this.#isSilent = false }
  }
}
