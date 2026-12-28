import {
  groupTrades, lastIndexAtOrBefore, loadDrawings, rangeStats, saveDrawings, validateTrades, watchDrawings,
  type Bar, type ChartIssue, type Drawing, type DrawingPoint, type DrawingTool, type PreferenceStorage, type Preferences, type SymbolMeta, type Trade, type TradeGroup,
} from '@kabu-chart/core'
import { renderDetailPanel, type Detail } from './detail-panel'
import { button, element } from './dom'
import type { MenuItem } from './extensions'
import type { MessageKey } from './i18n'
import type { OverlayLayer, OverlayLayerEvents } from './overlay-layer'
import type { Palette } from './theme'
import { ToolsMenu } from './tools-menu'

export interface AnalysisContext {
  readonly overlays: OverlayLayer | null
  readonly symbol: SymbolMeta | null
  /** 当前品种和周期的 K 线；尚未加载时为空数组 */
  readonly bars: readonly Bar[]
  readonly preferences: Preferences
  readonly messages: Record<MessageKey, string>
  readonly palette: Palette
  readonly storage: PreferenceStorage | null
  readonly menuItems: readonly MenuItem[]
}

export interface AnalysisHost {
  readonly context: () => AnalysisContext
  readonly update: (change: Partial<Preferences>) => void
  readonly toggleColor: () => void
  readonly toggleTheme: () => void
  readonly emitIssue: (issue: ChartIssue) => void
  /** 把键盘焦点放到图表上 */
  readonly focusChart: () => void
}

/** 工具菜单、区间统计、画线和买卖点的状态。 */
export class Analysis {
  readonly toolsButton = button({ 'data-testid': 'tools', 'aria-expanded': 'false' }, '✎', () => this.toggleMenu(!this.#isMenuOpen))
  readonly detailBox = element('div', { class: 'detail', 'data-testid': 'detail', role: 'status', hidden: '' })
  readonly #menu: ToolsMenu
  #isMenuOpen = false
  #trades: readonly Trade[] = []
  #tradeGroups: readonly TradeGroup[] = []
  #markedBars = 0
  #drawings: readonly Drawing[] = []
  #range: { readonly start: number; readonly end: number } | null = null
  #detail: Detail | null = null
  /** 已上报过的成交，避免每次刷新重复上报 */
  #reported: ReadonlySet<string> = new Set()

  /** 交给 ChartView 的图层事件 */
  readonly overlayEvents: OverlayLayerEvents = {
    onDrawingsChange: (drawings) => {
      if (this.#detail?.kind === 'hint') this.#showDetail(null)
      this.#saveDrawings(drawings)
    },
    onSelect: (id) => {
      if (id) this.#showDetail({ kind: 'drawing', id })
      else if (this.#detail?.kind === 'drawing') this.#dismiss()
    },
    onRange: (range) => {
      this.#range = range
      if (range) this.#showRange()
      else this.#showDetail(null)
    },
    onTrade: (group) => this.#showDetail({ kind: 'trades', group }),
  }

  constructor(private readonly host: AnalysisHost) {
    this.#menu = new ToolsMenu({
      onMainIndicator: (mainIndicator) => host.update({ mainIndicator }),
      onIchimokuParams: (ichimokuParams) => host.update({ ichimokuParams }),
      onRange: () => this.#start({ kind: 'hint', key: 'hint.range' }, (overlays) => overlays.startRange(host.context().palette.accent)),
      onDraw: (tool: DrawingTool) => this.#start({ kind: 'hint', key: 'hint.draw' }, (overlays) => overlays.startDrawing(tool)),
      onClearDrawings: () => {
        host.context().overlays?.setDrawings([])
        if (this.#detail?.kind === 'drawing') this.#dismiss()
        this.#saveDrawings([])
      },
      onColor: host.toggleColor,
      onTheme: host.toggleTheme,
    })
  }

  /** 同一品种的其他图表保存画线后，这里显示同样的内容。 */
  readonly #onPeerDrawings = (code: string, drawings: readonly Drawing[]): void => {
    const { overlays, symbol, storage } = this.host.context()
    if (!storage || symbol?.code !== code) return
    if (overlays?.pending === 'drawing' || this.#detail?.kind === 'drawing') this.cancel()
    this.#drawings = drawings
    overlays?.setDrawings(drawings)
    overlays?.syncDrawings()
    this.renderMenu()
  }

  /** 组件接入页面时调用，返回的函数在移除时调用。 */
  watchPeers(): () => void { return watchDrawings(this.#onPeerDrawings) }

  get isMenuOpen(): boolean { return this.#isMenuOpen }
  get menuNode(): HTMLElement { return this.#menu.node }

  set trades(input: readonly Trade[]) {
    const { trades, problems } = validateTrades(input)
    if (problems.length > 0) this.host.emitIssue({ code: 'invalid-trade', message: problems.join('；') })
    this.#trades = trades
    this.#renderTrades()
  }

  tradesAt(index: number): readonly TradeGroup[] { return this.#tradeGroups.filter((group) => group.index === index) }

  /** 清除上一个品种的内容。必须在品种和 K 线状态清空之后调用。 */
  clearSymbol(): void {
    this.#drawings = []
    this.#reported = new Set()
    this.cancel()
    this.host.context().overlays?.setDrawings([])
    this.#renderTrades()
  }

  loadSymbol({ code }: SymbolMeta): void {
    const { overlays, storage } = this.host.context()
    this.#drawings = loadDrawings(storage, code)
    overlays?.setDrawings(this.#drawings)
  }

  /** 取消未完成的操作，清除区间和明细。画线和买卖点保留。 */
  cancel(): void {
    const { overlays } = this.host.context()
    overlays?.cancel()
    overlays?.clearRange()
    this.#range = null
    this.#showDetail(null)
  }

  render(): void {
    this.toolsButton.setAttribute('aria-label', this.host.context().messages['action.tools'])
    this.renderMenu()
    this.#showDetail(this.#detail)
    this.refresh()
  }

  /** K 线加载或补充历史之后调用。 */
  refresh(): void {
    this.host.context().overlays?.syncDrawings()
    this.#renderTrades()
    this.#renderRange()
  }

  /** 行情推送很频繁，只在新增 K 线或最后一根有成交时重画标记。 */
  onBar(): void {
    const count = this.host.context().bars.length
    if (count !== this.#markedBars || this.tradesAt(count - 1).length > 0) this.#renderTrades()
    this.#renderRange()
  }

  toggleMenu(isOpen: boolean): void {
    this.#isMenuOpen = isOpen
    this.#menu.toggle(isOpen)
    this.toolsButton.setAttribute('aria-expanded', String(isOpen))
    if (isOpen) this.renderMenu()
  }

  /** 键盘在光标处按 Enter */
  pick(point: DrawingPoint): void {
    const { overlays, palette } = this.host.context()
    overlays?.pickPoint(point, palette.accent)
  }

  /** 返回 true 表示按键已处理。 */
  handleKey(key: string): boolean {
    if ((key === 'Delete' || key === 'Backspace') && this.#detail?.kind === 'drawing' && !(this.#activeElement instanceof HTMLInputElement)) {
      this.host.context().overlays?.removeDrawing(this.#detail.id)
      return true
    }
    if (key !== 'Escape') return false
    if (this.#isMenuOpen) {
      this.toggleMenu(false)
      this.toolsButton.focus()
      return true
    }
    if (!this.#detail) return false
    this.#closeDetail()
    return true
  }

  get #activeElement(): Element | null { return (this.menuNode.getRootNode() as Document | ShadowRoot).activeElement }

  #start(hint: Detail, begin: (overlays: OverlayLayer) => void): void {
    const { overlays, bars } = this.host.context()
    this.toggleMenu(false)
    if (!overlays || bars.length === 0) return
    this.cancel()
    this.#showDetail(hint)
    begin(overlays)
    this.host.focusChart()
  }

  #closeDetail(): void {
    const isFocusInside = this.detailBox.contains(this.#activeElement)
    if (this.#detail?.kind === 'range' || this.#detail?.kind === 'hint') this.cancel()
    else this.#dismiss()
    // 面板关闭后按钮消失，把焦点还给图表，方向键和 Esc 才能继续使用
    if (isFocusInside) this.host.focusChart()
  }

  /** 关闭明细。区间还在图上时回到区间统计。 */
  #dismiss(): void {
    this.#showDetail(null)
    this.#showRange()
  }

  #saveDrawings(drawings: readonly Drawing[]): void {
    const { symbol, storage } = this.host.context()
    this.#drawings = drawings
    if (symbol) saveDrawings(storage, symbol.code, drawings, this.#onPeerDrawings)
    this.renderMenu()
  }

  renderMenu(): void {
    const { messages, preferences, menuItems } = this.host.context()
    this.#menu.render(messages, preferences, this.#drawings.length > 0, menuItems)
  }

  #showDetail(detail: Detail | null): void {
    const { messages, preferences, symbol } = this.host.context()
    this.#detail = detail
    renderDetailPanel(this.detailBox, detail, {
      messages, period: preferences.period, precision: symbol?.pricePrecision ?? 0,
      onClose: () => this.#closeDetail(),
      onDelete: (id) => {
        this.host.context().overlays?.removeDrawing(id)
        this.host.focusChart()
      },
    })
  }

  /** 数据变化时刷新区间统计；正在看其他面板时不打断。 */
  #renderRange(): void {
    if (this.#detail?.kind === 'range') this.#showRange()
  }

  #showRange(): void {
    const { bars } = this.host.context()
    if (!this.#range || bars.length === 0) return
    const { start, end } = this.#range
    const stats = rangeStats(bars, lastIndexAtOrBefore(bars, start), lastIndexAtOrBefore(bars, end))
    if (stats) this.#showDetail({ kind: 'range', stats })
  }

  #renderTrades(): void {
    const { overlays, symbol, bars, preferences, messages, palette } = this.host.context()
    if (!overlays) return
    const own = this.#trades.filter(({ code }) => code === symbol?.code)
    const { groups, unmatched } = groupTrades(own, bars, preferences.period)
    if (bars.length > 0) this.#reportUnmatched(unmatched)
    this.#tradeGroups = groups
    this.#markedBars = bars.length
    overlays.setTrades(groups, ({ side, trades }) => ({
      side, color: side === 'buy' ? palette.up : palette.down, surface: palette.surface,
      text: `${messages[`trade.${side}`]}${trades.length > 1 ? trades.length : ''}`,
    }))
  }

  #reportUnmatched(unmatched: readonly Trade[]): void {
    const fresh = unmatched.filter(({ id }) => !this.#reported.has(id))
    this.#reported = new Set([...this.#reported, ...fresh.map(({ id }) => id)])
    for (const { id } of fresh) this.host.emitIssue({ code: 'unmatched-trade', message: `成交 ${id} 的时刻没有 K 线` })
  }
}
