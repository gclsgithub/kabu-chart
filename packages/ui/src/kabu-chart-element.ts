import {
  BarFeed, barEnd, barInfoAt, COLOR_SCHEMES, findFloatSharesProblem, findMarginProblem, findSymbolProblem, loadDailyBars, loadPreferences, nextSubIndicator, PERIODS,
  savePreferences, SUB_INDICATORS, THEMES,
  type Bar, type ChartDataAdapter, type ChartIssue, type FloatShares, type IssueCode, type MarginBalance, type PeriodId, type Preferences,
  type SymbolMeta, type Trade,
} from '@kabu-chart/core'
import { findRuleTableProblems, priceLimitsFor, selectRuleTable, tokyoDate, type RuleTable, type PriceLimits } from '@kabu-chart/rules-jp'
import { Analysis } from './analysis'
import { ChartView, type CursorPosition } from './chart-view'
import { applyStyles, button, element } from './dom'
import { ExtensionRegistry, type ChartExtension, type ExtensionState, type SharedSettings } from './extensions'
import { formatClock, formatPrice, formatRate, formatSigned, isIntraday } from './format'
import { MESSAGES, periodKey, resolveLocale, type MessageKey } from './i18n'
import { directionOf, fitInfoPanel, panelSide, renderInfoPanel } from './info-panel'
import { createKLineLoader } from './kline-loader'
import { paletteVariables, STYLES } from './styles'
import { ICHIMOKU_COLORS, paletteFor, type Palette } from './theme'

type Cover = { readonly key: MessageKey; readonly reason?: string; readonly retry?: () => void } | null

const following = <T,>(options: readonly T[], current: T): T =>
  options[(options.indexOf(current) + 1) % options.length] ?? current

function browserStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/**
 * <kabu-chart symbol="..." locale="ja|zh|en" persist="off" extra-indicator="KDJ" sub-panes="0|1|2" settings-key="..." default-period="1d">
 * extra-indicator 是第三个固定副图。settings-key 让同一页面的多个图表分别保存设置。
 * extra-indicator、settings-key 和 default-period 在连接到页面前设置。
 * 事件：kabu-issue（detail: ChartIssue）、kabu-period-change（detail: PeriodId）
 */
export class KabuChartElement extends HTMLElement {
  static readonly observedAttributes = ['symbol', 'locale', 'sub-panes']

  #adapter: ChartDataAdapter | null = null
  #ruleTables: readonly RuleTable[] = []
  #preferences: Preferences = loadPreferences(null)
  #view: ChartView | null = null
  #feed: BarFeed | null = null
  #symbol: SymbolMeta | null = null
  /** 图表里的 K 线是否属于当前品种和周期。KLineChart 切换时会保留旧 K 线。 */
  #hasCurrentBars = false
  #floatShares: readonly FloatShares[] = []
  #margin: readonly MarginBalance[] = []
  /** 已上报过的指标，避免每次重算重复上报 */
  #failedIndicators: ReadonlySet<string> = new Set()
  #symbolRequest = new AbortController()
  #lastUpdate: number | null = null
  #isInterrupted = false
  /** 中断后已重新订阅，但还没收到推送 */
  #isResubscribed = false
  #retryHistory: (() => void) | null = null
  #cover: Cover = null
  #resize: ResizeObserver | null = null

  readonly #name = element('span', { class: 'name' })
  readonly #quote = element('span', { class: 'quote', 'data-testid': 'quote' })
  readonly #extensions = new ExtensionRegistry(
    {
      getState: () => this.#extensionState,
      getRange: () => (this.#hasCurrentBars ? this.#view?.visibleRange ?? null : null),
      loadDailyBars: async (maxCount, signal) => {
        const code = this.#symbol?.code
        if (!this.#adapter || !code) return []
        return loadDailyBars(this.#adapter, code, maxCount, signal, (problems) =>
          this.#emitIssue({ code: 'invalid-bar', message: problems.join('；') }))
      },
      setCursor: (span) => { if (!span || this.#hasCurrentBars) this.#view?.setRemoteCursor(span) },
      showRange: (range) => { if (this.#hasCurrentBars) this.#view?.showRange(range) },
      setSettings: (change) => this.#update(change, false),
    },
    () => this.#analysis.renderMenu(),
    (issue) => this.#emitIssue(issue),
  )
  /** 加入页面前要求的设置，读取已保存的设置后再应用 */
  #pendingSettings: Partial<Preferences> = {}
  #unwatchPeers: (() => void) | null = null
  readonly #analysis = new Analysis({
    context: () => ({
      overlays: this.#view?.overlays ?? null, symbol: this.#symbol, bars: this.#currentBars, preferences: this.#preferences,
      messages: this.#messages, palette: this.#palette, storage: this.#storage,
      menuItems: this.#extensions.menuItems,
    }),
    update: (change) => this.#update(change),
    toggleColor: () => this.#update({ colorScheme: following(COLOR_SCHEMES, this.#preferences.colorScheme) }),
    toggleTheme: () => this.#update({ theme: following(THEMES, this.#preferences.theme) }),
    emitIssue: (issue) => this.#emitIssue(issue),
    focusChart: () => this.#view?.focus(),
  })
  readonly #fullscreenButton = button({ 'data-testid': 'fullscreen' }, '⛶', () => void this.#toggleFullscreen())
  readonly #toolbar = element('div', { class: 'toolbar', role: 'group' })
  readonly #notice = element('div', { class: 'notice', role: 'status', hidden: '' })
  readonly #canvas = element('div', { class: 'canvas' })
  readonly #titles = [this.#createTitle(0), this.#createTitle(1)] as const
  readonly #info = element('dl', { class: 'info', 'data-testid': 'info', hidden: '' })
  readonly #coverBox = element('div', { class: 'cover', role: 'status', hidden: '' })
  readonly #root = element('div', { class: 'root' },
    element('div', { class: 'header' }, this.#name, this.#quote, this.#analysis.toolsButton, this.#fullscreenButton),
    this.#toolbar, this.#extensions.statusArea, this.#notice,
    element('div', { class: 'plot' },
      element('div', { class: 'stage' }, this.#canvas, this.#extensions.layerArea, ...this.#titles, this.#info, this.#analysis.detailBox, this.#coverBox),
      this.#extensions.sideArea, this.#analysis.menuNode))

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    applyStyles(shadow, STYLES)
    shadow.append(this.#root)
    for (const period of PERIODS) {
      this.#toolbar.append(button({ 'data-period': period }, '', () => this.#selectPeriod(period)))
    }
    this.#canvas.addEventListener('pointerdown', () => this.#analysis.toggleMenu(false))
  }

  get adapter(): ChartDataAdapter | null { return this.#adapter }
  set adapter(adapter: ChartDataAdapter | null) {
    this.#adapter = adapter
    if (this.isConnected) this.#start()
  }

  /** 已核对的呼値/制限値幅表。不传时只显示适配器提供的涨跌停价格。 */
  set ruleTables(tables: readonly RuleTable[]) {
    this.#ruleTables = tables.filter((table) => {
      const problems = findRuleTableProblems(table)
      if (problems.length > 0) this.#emitIssue({ code: 'invalid-rule-table', message: problems.join('；') })
      return problems.length === 0
    })
    this.#renderLimits()
    this.#extensions.emit('onState', this.#extensionState)
  }

  /** 全部品种的成交记录。只显示代码与当前品种相同的部分。 */
  set trades(trades: readonly Trade[]) { this.#analysis.trades = trades }

  /** 加入扩展，返回移除函数。扩展在组件移出页面后仍然保留。 */
  use(extension: ChartExtension): () => void {
    const remove = this.#extensions.add(extension)
    if (this.#view) this.#render()
    return remove
  }

  connectedCallback(): void {
    this.#preferences = { ...loadPreferences(this.#storage, this.#settingsKey, this.#defaultPeriod), ...this.#pendingSettings }
    if (Object.keys(this.#pendingSettings).length > 0) savePreferences(this.#storage, this.#preferences, this.#settingsKey)
    this.#pendingSettings = {}
    this.#unwatchPeers = this.#analysis.watchPeers()
    this.#adoptEarlyProperties()
    this.#render()
    if (this.#adapter) this.#start()
    this.addEventListener('keydown', this.#onKeyDown)
    document.addEventListener('fullscreenchange', this.#onFullscreenChange)
  }

  /** 组件注册前赋值会在元素上留下普通属性并遮住 setter，这里取出后重新赋值。 */
  #adoptEarlyProperties(): void {
    const early = this as { adapter?: ChartDataAdapter | null; ruleTables?: readonly RuleTable[]; trades?: readonly Trade[] }
    if (Object.hasOwn(this, 'adapter')) {
      const { adapter } = early
      delete early.adapter
      this.#adapter = adapter ?? null
    }
    if (Object.hasOwn(this, 'ruleTables')) {
      const { ruleTables } = early
      delete early.ruleTables
      this.ruleTables = ruleTables ?? []
    }
    if (Object.hasOwn(this, 'trades')) {
      const { trades } = early
      delete early.trades
      this.trades = trades ?? []
    }
  }

  disconnectedCallback(): void {
    this.#unwatchPeers?.()
    this.removeEventListener('keydown', this.#onKeyDown)
    document.removeEventListener('fullscreenchange', this.#onFullscreenChange)
    this.#stop()
  }

  attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
    if (previous === value || !this.#view) return
    if (name === 'locale') this.#render()
    else if (name === 'sub-panes') this.#applySubPanes()
    else void this.#loadSymbol()
  }

  get #storage(): Storage | null { return this.getAttribute('persist') === 'off' ? null : browserStorage() }
  get #settingsKey(): string { return this.getAttribute('settings-key') ?? '' }
  get #defaultPeriod(): PeriodId | undefined { return PERIODS.find((period) => period === this.getAttribute('default-period')) }
  get #subPaneCount(): number {
    const count = Number(this.getAttribute('sub-panes') ?? 2)
    return count === 0 || count === 1 ? count : 2
  }
  get #extensionState(): ExtensionState {
    const { period, theme, colorScheme } = this.#preferences
    return {
      period, theme, colorScheme, symbol: this.#symbol, bars: this.#currentBars, floatShares: this.#floatShares,
      ruleTable: this.#ruleTable, priceLimits: this.#priceLimits, streamStatus: this.#isInterrupted ? 'interrupted' : 'live',
      palette: this.#palette, locale: resolveLocale(this.getAttribute('locale')),
    }
  }
  get #ruleTable(): RuleTable | null { return selectRuleTable(this.#ruleTables, tokyoDate(Date.now())) }
  get #priceLimits(): PriceLimits | null {
    return this.#symbol && priceLimitsFor(this.#ruleTable, this.#symbol.basePrice, this.#symbol.priceLimits)
  }
  get #messages(): Record<MessageKey, string> { return MESSAGES[resolveLocale(this.getAttribute('locale'))] }
  get #currentBars(): readonly Bar[] { return this.#hasCurrentBars ? (this.#view?.bars as Bar[] | undefined) ?? [] : [] }
  get #palette(): Palette { return paletteFor(this.#preferences.colorScheme, this.#preferences.theme) }

  #start(): void {
    this.#stop()
    const adapter = this.#adapter
    if (!adapter) return
    const feed = new BarFeed(adapter, (issue) => this.#emitIssue(issue))
    const view = new ChartView(this.#canvas, {
      onCursor: (cursor) => this.#onCursor(cursor),
      onLayout: () => this.#placeTitles(),
      onRemoteCursor: (span) => {
        this.#renderInfo(null)
        this.#extensions.emit('onCursor', span, true)
      },
      onVisibleRange: () => {
        const range = this.#hasCurrentBars ? view.visibleRange : null
        if (range) this.#extensions.emit('onRange', range)
      },
      canTap: () => !this.#analysis.isMenuOpen,
      onTap: (price) => this.#extensions.emit('onTap', price),
      onScale: (scale) => this.#extensions.emit('onDraw', scale),
      onIndicatorError: (name, error) => this.#reportIndicator(name, error),
      onPick: (point) => this.#analysis.pick(point),
      ...this.#analysis.overlayEvents,
    })
    this.#feed = feed
    this.#view = view
    view.setPeriod(this.#preferences.period)
    this.#render()
    this.#applySubPanes()
    const extra = SUB_INDICATORS.find((name) => name === this.getAttribute('extra-indicator'))
    if (extra) view.addFixedIndicator(extra)
    view.setLoader(this.#createLoader(feed))
    this.#resize = new ResizeObserver(() => requestAnimationFrame(() => {
      this.#view?.refitAfterResize()
      this.#placeTitles()
      this.#fitInfo()
    }))
    this.#resize.observe(this.#canvas)
    // 明细打开或关闭时，信息面板要让开或回到原位
    this.#resize.observe(this.#analysis.detailBox)
    void this.#loadSymbol()
  }

  #stop(): void {
    this.#symbolRequest.abort()
    this.#resize?.disconnect()
    this.#feed?.close()
    this.#view?.destroy()
    this.#feed = null
    this.#view = null
    this.#clearSymbol('')
    this.#renewStream()
    this.#setCover(null)
    for (const title of this.#titles) title.hidden = true
  }

  /** 清除上一个品种的全部显示，避免与新品种混淆。 */
  #clearSymbol(name: string): void {
    this.#symbol = null
    this.#hasCurrentBars = false
    this.#floatShares = []
    this.#margin = []
    this.#failedIndicators = new Set()
    this.#analysis.clearSymbol()
    this.#lastUpdate = null
    this.#name.textContent = name
    this.#quote.textContent = ''
    this.#info.hidden = true
    this.#view?.reset()
    this.#renderLimits()
    this.#extensions.emit('onState', this.#extensionState)
  }

  #createLoader(feed: BarFeed) {
    return createKLineLoader(feed, (ticker) => (ticker === this.#symbol?.code ? this.#preferences.period : null), {
      onLoading: () => {
        this.#hasCurrentBars = false
        this.#renewStream()
        this.#setCover({ key: 'status.loading' })
      },
      onLoaded: (isEmpty) => {
        this.#hasCurrentBars = true
        this.#lastUpdate = Date.now()
        this.#view?.fitInitialRange()
        this.#setCover(isEmpty ? { key: 'status.empty' } : null)
        this.#renderQuote()
        this.#renderLimits()
        this.#analysis.refresh()
        this.#extensions.emit('onState', this.#extensionState)
      },
      onLoadFailed: (error, retry) => this.#fail('load-failed', error, retry),
      onHistoryFailed: (error, retry) => {
        this.#emitIssue(this.#issue('history-failed', error))
        this.#retryHistory = retry
        this.#renderNotice()
      },
      onHistoryLoaded: () => {
        this.#retryHistory = null
        this.#renderNotice()
        this.#analysis.refresh()
        this.#view?.continueRange()
        this.#view?.refreshCursor()
      },
      onBar: (bar) => this.#onBar(bar),
      onStatus: (status) => {
        this.#isInterrupted = status === 'interrupted'
        this.#isResubscribed = false
        this.#renderNotice()
        this.#extensions.emit('onState', this.#extensionState)
      },
    })
  }

  async #loadSymbol(): Promise<void> {
    this.#symbolRequest.abort()
    this.#feed?.close()
    const request = new AbortController()
    this.#symbolRequest = request
    const code = this.getAttribute('symbol')
    const adapter = this.#adapter
    this.#clearSymbol(code ?? '')
    this.#renewStream()
    if (!code || !adapter) return this.#setCover({ key: 'status.empty' })
    this.#setCover({ key: 'status.loading' })
    try {
      const symbol = await adapter.getSymbol(code, request.signal)
      if (request.signal.aborted) return
      const problem = findSymbolProblem(symbol)
      if (problem) return this.#fail('invalid-symbol', new Error(problem), () => void this.#loadSymbol())
      this.#symbol = symbol
      this.#name.textContent = `${symbol.name} ${symbol.code}`
      this.#view?.setSymbol(symbol)
      this.#analysis.loadSymbol(symbol)
      this.#render()
      void this.#loadOptional(request.signal, adapter.getFloatShares?.bind(adapter), code, findFloatSharesProblem, (shares) => {
        this.#floatShares = shares
        this.#extensions.emit('onState', this.#extensionState)
        this.#view?.refreshCursor()
      })
      void this.#loadOptional(request.signal, adapter.getMarginBalance?.bind(adapter), code, findMarginProblem, (margin) => {
        this.#margin = margin
        this.#applyAppearance()
      })
    } catch (error) {
      if (!request.signal.aborted) this.#fail('symbol-failed', error, () => void this.#loadSymbol())
    }
  }

  /** 可选数据失败时只上报，不影响图表。 */
  async #loadOptional<T>(
    signal: AbortSignal,
    load: ((code: string, signal: AbortSignal) => Promise<readonly T[]>) | undefined,
    code: string,
    findProblem: (items: readonly T[]) => string | null,
    apply: (items: readonly T[]) => void,
  ): Promise<void> {
    try {
      const items = await load?.(code, signal)
      if (signal.aborted || !items) return
      const problem = findProblem(items)
      if (problem) throw new Error(problem)
      apply(items)
    } catch (error) {
      if (!signal.aborted) this.#emitIssue(this.#issue('optional-data-failed', error))
    }
  }

  #selectPeriod(period: PeriodId): void {
    if (period === this.#preferences.period) return
    this.#update({ period })
    this.dispatchEvent(new CustomEvent('kabu-period-change', { detail: period, bubbles: true, composed: true }))
  }

  #update(change: Partial<Preferences>, isByUser = true): void {
    if (!this.isConnected) this.#pendingSettings = { ...this.#pendingSettings, ...change }
    // KLineChart 收到相同周期时不会重新加载
    const isPeriodChanged = change.period !== undefined && change.period !== this.#preferences.period
    this.#preferences = { ...this.#preferences, ...change }
    if (this.isConnected) savePreferences(this.#storage, this.#preferences, this.#settingsKey)
    if (change.period && isPeriodChanged) {
      this.#analysis.cancel()
      this.#hasCurrentBars = false
      this.#view?.setPeriod(change.period)
    }
    this.#render()
    if (isByUser) this.#notifySettings(change)
  }

  #notifySettings({ period, theme, colorScheme }: Partial<Preferences>): void {
    const shared: Partial<SharedSettings> = {
      ...(period ? { period } : {}), ...(theme ? { theme } : {}), ...(colorScheme ? { colorScheme } : {}),
    }
    if (Object.keys(shared).length > 0) this.#extensions.emit('onSettings', shared)
  }

  #createTitle(slot: 0 | 1): HTMLButtonElement {
    return button({ class: 'pane-title', 'data-testid': `sub-${slot}`, hidden: '' }, '', () => {
      const [first, second] = this.#preferences.subIndicators
      const next = nextSubIndicator(slot === 0 ? first : second)
      this.#update({ subIndicators: slot === 0 ? [next, second] : [first, next] })
      this.#view?.setSubIndicator(slot, next)
    })
  }

  #onBar(bar: Bar): void {
    // KLineChart 会忽略早于最后一根的推送，报价也要一致
    if (bar.timestamp < (this.#view?.bars.at(-1)?.timestamp ?? 0)) return
    this.#lastUpdate = Date.now()
    if (this.#isInterrupted && this.#isResubscribed) {
      this.#isInterrupted = false
      this.#renderNotice()
      this.#extensions.emit('onState', this.#extensionState)
    }
    if (this.#cover?.key === 'status.empty') this.#setCover(null)
    this.#renderQuote(bar)
    this.#analysis.onBar()
    this.#extensions.emit('onBar', bar)
    this.#view?.refreshCursor()
  }

  /** 换周期、品种或数据来源，或在页面上移动后重新订阅。行情可能仍未恢复，所以保留中断状态，直到收到 live 或新的推送。 */
  #renewStream(): void {
    this.#isResubscribed = true
    this.#retryHistory = null
    this.#renderNotice()
  }

  #issue(code: IssueCode, cause: unknown): ChartIssue {
    return { code, message: cause instanceof Error ? cause.message : String(cause), cause }
  }

  #fail(code: IssueCode, error: unknown, retry: () => void): void {
    const issue = this.#issue(code, error)
    this.#emitIssue(issue)
    this.#setCover({ key: 'status.loadFailed', reason: issue.message, retry })
  }

  #emitIssue(issue: ChartIssue): void {
    this.dispatchEvent(new CustomEvent('kabu-issue', { detail: issue, bubbles: true, composed: true }))
  }

  #reportIndicator(name: string, error: unknown): void {
    if (this.#failedIndicators.has(name)) return
    this.#failedIndicators = new Set([...this.#failedIndicators, name])
    const issue = this.#issue('indicator-failed', error)
    this.#emitIssue({ ...issue, message: `${name}: ${issue.message}` })
  }

  // ---- 渲染 ----

  #applyAppearance(): void {
    const { period, mainIndicator, ichimokuParams, theme } = this.#preferences
    this.#view?.applyStyle({
      palette: this.#palette, period, messages: this.#messages, mainIndicator, ichimokuParams,
      ichimokuColors: ICHIMOKU_COLORS[theme], margin: this.#margin,
      hasExtensions: !this.#extensions.isEmpty,
    })
    // applyStyle 会重置最新价标签的颜色
    this.#renderQuote()
  }

  #render(): void {
    const messages = this.#messages
    const palette = this.#palette
    const { period, subIndicators } = this.#preferences
    this.#root.style.cssText = paletteVariables(palette)
    this.#toolbar.setAttribute('aria-label', messages['label.periods'])
    for (const node of this.#toolbar.querySelectorAll<HTMLButtonElement>('[data-period]')) {
      const id = node.dataset.period as PeriodId
      node.textContent = messages[periodKey(id)]
      node.setAttribute('aria-pressed', String(id === period))
    }
    this.#titles.forEach((title, slot) => {
      const id = subIndicators[slot]
      const name = id === 'MARGIN' ? messages['indicator.MARGIN'] : id ?? ''
      title.textContent = `${name} ▸`
      title.setAttribute('aria-label', `${name}: ${messages['action.nextIndicator']}`)
    })
    this.#view?.setLabel(messages['label.chart'])
    this.#applyAppearance()
    this.#renderFullscreen()
    this.#renderLimits()
    this.#renderNotice()
    this.#setCover(this.#cover)
    this.#analysis.render()
    this.#view?.refreshCursor()
    this.#extensions.emit('onState', this.#extensionState)
  }

  #onCursor(cursor: CursorPosition | null): void {
    this.#renderInfo(cursor)
    const bar = cursor && this.#currentBars[cursor.index]
    this.#extensions.emit('onCursor', bar ? { start: bar.timestamp, end: barEnd(bar.timestamp, this.#preferences.period) } : null, false)
  }

  #renderInfo(cursor: CursorPosition | null): void {
    const view = this.#view
    const symbol = this.#symbol
    if (!view || !symbol || !cursor || !this.#hasCurrentBars) {
      this.#info.hidden = true
      return
    }
    const info = barInfoAt(view.bars as Bar[], cursor.index, this.#floatShares)
    renderInfoPanel(this.#info, info, panelSide(cursor.x, view.width), {
      period: this.#preferences.period, precision: symbol.pricePrecision, messages: this.#messages,
      trades: this.#analysis.tradesAt(cursor.index),
    })
    this.#fitInfo()
  }

  #fitInfo(): void {
    fitInfoPanel(this.#info, this.#analysis.detailBox, this.#canvas.clientHeight)
  }

  #renderQuote(bar?: Bar): void {
    const symbol = this.#symbol
    const close = (bar ?? this.#view?.bars.at(-1))?.close
    if (!symbol || !this.#hasCurrentBars || close === undefined) return
    const change = close - symbol.basePrice
    const direction = directionOf(change)
    this.#quote.dataset.direction = direction
    this.#view?.setLastPriceColor(this.#palette[direction])
    this.#quote.textContent =
      `${formatPrice(close, symbol.pricePrecision)} ${formatSigned(change, symbol.pricePrecision)} (${formatRate(change / symbol.basePrice, true)})`
  }

  /** 涨跌停只对当天有意义，所以只画在分时和分钟图上。 */
  #renderLimits(): void {
    const messages = this.#messages
    const limits = isIntraday(this.#preferences.period) ? this.#priceLimits : null
    this.#view?.setLimits(limits, { upper: messages['limit.upper'], lower: messages['limit.lower'] }, this.#palette)
  }

  #renderNotice(): void {
    const messages = this.#messages
    const retry = this.#retryHistory
    this.#notice.hidden = !this.#isInterrupted && !retry
    const time = this.#lastUpdate === null ? '' : formatClock(this.#lastUpdate)
    this.#notice.replaceChildren(
      ...(this.#isInterrupted ? [element('span', {}, `${messages['status.interrupted']} ${time}`)] : []),
      ...(retry ? [element('span', {}, messages['status.historyFailed']), button({ class: 'retry' }, messages['action.retry'], () => {
        this.#retryHistory = null
        this.#renderNotice()
        retry()
      })] : []),
    )
  }

  #setCover(cover: Cover): void {
    this.#cover = cover
    this.#coverBox.hidden = cover === null
    if (!cover) return
    const { reason, retry } = cover
    const messages = this.#messages
    this.#coverBox.replaceChildren(
      messages[cover.key],
      ...(reason ? [element('div', { class: 'reason' }, reason)] : []),
      ...(retry ? [button({ class: 'retry' }, messages['action.retry'], retry)] : []),
    )
  }

  /** 增减副图，不重新加载，也不改变位置。 */
  #applySubPanes(): void {
    for (const slot of [0, 1] as const) {
      this.#view?.setSubIndicator(slot, slot < this.#subPaneCount ? this.#preferences.subIndicators[slot] : null)
    }
  }

  #placeTitles(): void {
    const positions = this.#view?.paneTitlePositions() ?? []
    if (positions.length === 0) this.#analysis.detailBox.style.removeProperty('--sub-top')
    for (const title of this.#titles) title.hidden = true
    for (const { slot, top } of positions) {
      if (slot === 0) this.#analysis.detailBox.style.setProperty('--sub-top', `${top}px`)
      this.#titles[slot].style.top = `${top}px`
      this.#titles[slot].hidden = false
    }
  }

  // ---- 全屏 ----

  /** 组件位于其他 shadow root 内时，document.fullscreenElement 指向外层宿主，所以要问所在的根节点。 */
  get #isNativeFullscreen(): boolean {
    return (this.getRootNode() as Document | ShadowRoot).fullscreenElement === this
  }

  get #isFullscreen(): boolean {
    return this.#isNativeFullscreen || this.#root.hasAttribute('data-pseudo-fullscreen')
  }

  readonly #onFullscreenChange = (): void => this.#renderFullscreen()

  readonly #onKeyDown = (event: KeyboardEvent): void => {
    if (this.#analysis.handleKey(event.key) || event.key !== 'Escape') return
    if (!this.#info.hidden) this.#view?.clearCursor()
    else if (this.#root.hasAttribute('data-pseudo-fullscreen')) this.#setPseudoFullscreen(false)
  }

  async #toggleFullscreen(): Promise<void> {
    if (this.#isNativeFullscreen) return document.exitFullscreen()
    if (this.#isFullscreen) return this.#setPseudoFullscreen(false)
    try {
      await this.requestFullscreen()
    } catch {
      // iPhone 等不支持元素全屏的环境，改为铺满网页
      return this.#setPseudoFullscreen(true)
    }
    const orientation = screen.orientation as ScreenOrientation & { lock?: (type: string) => Promise<void> }
    // 桌面和 iOS 不支持锁定方向，此时保持当前方向即可
    await orientation.lock?.('landscape').catch(() => undefined)
  }

  #setPseudoFullscreen(isOn: boolean): void {
    this.#root.toggleAttribute('data-pseudo-fullscreen', isOn)
    this.style.contain = isOn ? 'none' : ''
    this.#renderFullscreen()
  }

  #renderFullscreen(): void {
    const key = this.#isFullscreen ? 'action.exitFullscreen' : 'action.fullscreen'
    this.#fullscreenButton.setAttribute('aria-label', this.#messages[key])
  }
}

export function defineKabuChart(tag = 'kabu-chart'): void {
  if (!customElements.get(tag)) customElements.define(tag, KabuChartElement)
}
