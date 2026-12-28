import type { Bar, ChartIssue, FloatShares, Preferences, StreamStatus, SymbolMeta } from '@kabu-chart/core'
import type { PriceLimits, RuleTable } from '@kabu-chart/rules-jp'
import { element } from './dom'
import type { Locale } from './i18n'
import type { Palette } from './theme'

/** 半开区间 [start, end)，UTC 毫秒 */
export interface TimeSpan {
  readonly start: number
  readonly end: number
}

export type SharedSettings = Pick<Preferences, 'period' | 'theme' | 'colorScheme'>

export interface ExtensionState extends SharedSettings {
  readonly symbol: SymbolMeta | null
  /** 当前品种和周期已加载的 K 线；加载中为空数组 */
  readonly bars: readonly Bar[]
  readonly floatShares: readonly FloatShares[]
  /** 今天有效的规则表；没有传入时为 null */
  readonly ruleTable: RuleTable | null
  /** 当日涨跌停价格；无法确定时为 null */
  readonly priceLimits: PriceLimits | null
  readonly streamStatus: StreamStatus
  readonly palette: Palette
  readonly locale: Locale
}

/** 主图最近一次绘制时的价格刻度 */
export interface PriceScale {
  readonly toY: (price: number) => number
  readonly toPrice: (y: number) => number
  readonly height: number
}

export interface MenuItem {
  readonly key: string
  readonly label: string
  readonly isPressed: boolean
  readonly onSelect: () => void
}

export interface ExtensionHost {
  /** 主图右侧的一栏，放入内容后才占位置 */
  readonly sidePanel: HTMLElement
  /** 图表上方的一行，放入内容后才占位置 */
  readonly statusBar: HTMLElement
  /** 盖在图表上的透明层，左上角与主图对齐。默认不接收点击，需要点击的元素自己设置 pointer-events。 */
  readonly layer: HTMLElement
  getState(): ExtensionState
  getRange(): TimeSpan | null
  loadDailyBars(maxCount: number, signal: AbortSignal): Promise<readonly Bar[]>
  /** 显示其他图表传来的光标。只画十字线，不弹出信息面板。 */
  setCursor(span: TimeSpan | null): void
  /** 尽量显示这段时间；需要时继续加载历史。 */
  showRange(range: TimeSpan): void
  /** 不会触发 onSettings */
  setSettings(change: Partial<SharedSettings>): void
  setMenuItem(item: MenuItem | null): void
}

export interface ExtensionHandlers {
  /** 品种、K 线、流通股数、语言或外观改变 */
  readonly onState?: (state: ExtensionState) => void
  readonly onBar?: (bar: Bar) => void
  /** isRemote 表示光标来自 setCursor */
  readonly onCursor?: (span: TimeSpan | null, isRemote: boolean) => void
  /** 可见范围改变；由 showRange 引起的不通知 */
  readonly onRange?: (range: TimeSpan) => void
  /** 用户在这个图表里改了设置 */
  readonly onSettings?: (change: Partial<SharedSettings>) => void
  /** 用户轻点了主图上的某个价格。拖动、长按和画线时不通知。 */
  readonly onTap?: (price: number) => void
  readonly onDraw?: (scale: PriceScale) => void
  readonly onDetach?: () => void
}

export interface ChartExtension {
  attach(host: ExtensionHost): ExtensionHandlers
}

type HostCore = Omit<ExtensionHost, 'sidePanel' | 'statusBar' | 'layer' | 'setMenuItem'>
type EventName = Exclude<keyof ExtensionHandlers, 'onDetach'>

interface Entry {
  readonly extension: ChartExtension
  readonly sidePanel: HTMLElement
  readonly statusBar: HTMLElement
  readonly layer: HTMLElement
  handlers: ExtensionHandlers
  menuItem: MenuItem | null
}

/** 管理一个图表上的全部扩展。某个扩展出错时只移除它，图表继续工作。 */
export class ExtensionRegistry {
  readonly sideArea = element('div', { class: 'sides' })
  readonly statusArea = element('div', { class: 'strips' })
  readonly layerArea = element('div', { class: 'layers' })
  #entries: readonly Entry[] = []

  constructor(
    private readonly core: HostCore,
    private readonly onMenuChange: () => void,
    private readonly onIssue: (issue: ChartIssue) => void,
  ) {}

  get isEmpty(): boolean { return this.#entries.length === 0 }
  get menuItems(): readonly MenuItem[] { return this.#entries.flatMap(({ menuItem }) => menuItem ?? []) }

  add(extension: ChartExtension): () => void {
    const entry: Entry = {
      extension, handlers: {}, menuItem: null,
      sidePanel: element('div', { class: 'side' }), statusBar: element('div', { class: 'strip' }),
      layer: element('div', { class: 'layer' }),
    }
    this.#entries = [...this.#entries, entry]
    this.sideArea.append(entry.sidePanel)
    this.statusArea.append(entry.statusBar)
    this.layerArea.append(entry.layer)
    this.#guard(entry, () => {
      // 纯 JavaScript 的扩展可能没有返回值
      const handlers = extension.attach({
        ...this.core, sidePanel: entry.sidePanel, statusBar: entry.statusBar, layer: entry.layer,
        setMenuItem: (item) => {
          entry.menuItem = item && { ...item, onSelect: () => this.#guard(entry, item.onSelect) }
          this.onMenuChange()
        },
      }) as ExtensionHandlers | undefined
      entry.handlers = handlers ?? {}
    })
    return () => this.#remove(entry)
  }

  emit<K extends EventName>(name: K, ...args: Parameters<NonNullable<ExtensionHandlers[K]>>): void {
    for (const entry of this.#entries) {
      const handler = entry.handlers[name] as ((...values: typeof args) => void) | undefined
      if (handler) this.#guard(entry, () => handler(...args))
    }
  }

  #guard(entry: Entry, run: () => void): void {
    try {
      run()
    } catch (error) {
      this.#remove(entry)
      this.onIssue({ code: 'extension-failed', message: error instanceof Error ? error.message : String(error), cause: error })
    }
  }

  #remove(entry: Entry): void {
    if (!this.#entries.includes(entry)) return
    this.#entries = this.#entries.filter((item) => item !== entry)
    entry.sidePanel.remove()
    entry.statusBar.remove()
    entry.layer.remove()
    try {
      entry.handlers.onDetach?.()
    } catch (error) {
      this.onIssue({ code: 'extension-failed', message: `移除扩展时出错: ${String(error)}`, cause: error })
    }
    this.onMenuChange()
  }
}
