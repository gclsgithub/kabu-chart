import {
  DRAWING_TOOLS, isIchimokuParams, MAIN_INDICATORS, MAX_ICHIMOKU_PERIOD,
  type DrawingTool, type IchimokuParams, type MainIndicator, type Preferences,
} from '@kabu-chart/core'
import { button, element } from './dom'
import type { MenuItem } from './extensions'
import type { MessageKey } from './i18n'

export interface ToolsMenuEvents {
  readonly onMainIndicator: (name: MainIndicator) => void
  readonly onIchimokuParams: (params: IchimokuParams) => void
  readonly onRange: () => void
  readonly onDraw: (tool: DrawingTool) => void
  readonly onClearDrawings: () => void
  readonly onColor: () => void
  readonly onTheme: () => void
}

const PARAM_KEYS = ['param.tenkan', 'param.kijun', 'param.senkou'] as const

/** 工具菜单。只负责显示和转发操作，不保存状态。 */
export class ToolsMenu {
  readonly node = element('div', { class: 'menu', 'data-testid': 'menu', role: 'group', hidden: '' })
  readonly #params = PARAM_KEYS.map((key) =>
    element('input', { 'data-key': key, type: 'number', min: '1', max: String(MAX_ICHIMOKU_PERIOD), step: '1', inputmode: 'numeric' }))
  #isConfirmingClear = false

  constructor(private readonly events: ToolsMenuEvents) {
    for (const input of this.#params) input.addEventListener('change', () => this.#commitParams())
  }

  render(messages: Record<MessageKey, string>, { mainIndicator, ichimokuParams }: Pick<Preferences, 'mainIndicator' | 'ichimokuParams'>, hasDrawings: boolean, items: readonly MenuItem[] = []): void {
    const action = (key: MessageKey, onClick: () => void, attributes: Record<string, string> = {}): HTMLButtonElement =>
      button(attributes, messages[key], onClick)
    const focused = this.#focusedKey()
    this.node.setAttribute('aria-label', messages['action.tools'])
    this.#params.forEach((input, index) => {
      input.value = String(ichimokuParams[index])
      input.removeAttribute('aria-invalid')
    })
    const clear = action(this.#isConfirmingClear ? 'action.confirmClear' : 'action.clearDrawings', () => {
      const isConfirmed = this.#isConfirmingClear
      this.#isConfirmingClear = !isConfirmed
      if (isConfirmed) this.events.onClearDrawings()
      else this.render(messages, { mainIndicator, ichimokuParams }, hasDrawings, items)
    }, { 'data-key': 'clear' })
    clear.disabled = !hasDrawings
    this.node.replaceChildren(
      ...MAIN_INDICATORS.map((name) => action(`main.${name}`, () => this.events.onMainIndicator(name), {
        'data-key': name, 'aria-pressed': String(name === mainIndicator),
      })),
      ...(mainIndicator === 'ICHIMOKU' ? [element('div', { class: 'params' }, ...this.#params.map((input, index) =>
        element('label', {}, messages[PARAM_KEYS[index]!], input)))] : []),
      action('action.range', this.events.onRange, { 'data-key': 'range' }),
      ...DRAWING_TOOLS.map((tool) => action(`draw.${tool}`, () => this.events.onDraw(tool), { 'data-key': tool })),
      clear,
      ...items.map(({ key, label, isPressed, onSelect }) =>
        button({ 'data-key': `extension-${key}`, 'aria-pressed': String(isPressed) }, label, onSelect)),
      action('action.color', this.events.onColor, { 'data-key': 'color', 'data-testid': 'color' }),
      action('action.theme', this.events.onTheme, { 'data-key': 'theme', 'data-testid': 'theme' }),
    )
    if (focused) this.node.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus()
  }

  toggle(isOpen: boolean): void {
    this.node.hidden = !isOpen
    this.#isConfirmingClear = false
  }

  /** 重新渲染会替换按钮，需要把键盘焦点放回原来的位置。 */
  #focusedKey(): string | undefined {
    const active = (this.node.getRootNode() as Document | ShadowRoot).activeElement
    return active instanceof HTMLElement && this.node.contains(active) ? active.dataset.key : undefined
  }

  #commitParams(): void {
    const values = this.#params.map((input) => Number(input.value))
    this.#params.forEach((input) => input.toggleAttribute('aria-invalid', false))
    if (isIchimokuParams(values)) return this.events.onIchimokuParams(values)
    for (const input of this.#params) if (!input.checkValidity() || !input.value) input.setAttribute('aria-invalid', 'true')
  }
}
