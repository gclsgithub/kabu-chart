import type { Bar, ChartIssue, FloatShares, Preferences, SymbolMeta } from '@kabu-chart/core'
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
  readonly palette: Palette
  readonly locale: Locale
}

/** 主图最近一次绘制时的价格刻度 */
export interface PriceScale {
  readonly toY: (price: number) => number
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
  readonly onDraw?: (scale: PriceScale) => void
  readonly onDetach?: () => void
}

export interface ChartExtension {
  attach(host: ExtensionHost): ExtensionHandlers
}

type HostCore = Omit<ExtensionHost, 'sidePanel' | 'statusBar' | 'setMenuItem'>
type EventName = Exclude<keyof ExtensionHandlers, 'onDetach'>

interface Entry {
  readonly extension: ChartExtension
  readonly sidePanel: HTMLElement
  readonly statusBar: HTMLElement
  handlers: ExtensionHandlers
  menuItem: MenuItem | null
}

/** 管理一个图表上的全部扩展。某个扩展出错时只移除它，图表继续工作。 */
export class ExtensionRegistry {
  readonly sideArea = element('div', { class: 'sides' })
  readonly statusArea = element('div', { class: 'strips' })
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
    }
    this.#entries = [...this.#entries, entry]
    this.sideArea.append(entry.sidePanel)
    this.statusArea.append(entry.statusBar)
    this.#guard(entry, () => {
      // 纯 JavaScript 的扩展可能没有返回值
      const handlers = extension.attach({
        ...this.core, sidePanel: entry.sidePanel, statusBar: entry.statusBar,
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
    try {
      entry.handlers.onDetach?.()
    } catch (error) {
      this.onIssue({ code: 'extension-failed', message: `移除扩展时出错: ${String(error)}`, cause: error })
    }
    this.onMenuChange()
  }
}
