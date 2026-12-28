type Attributes = Readonly<Record<string, string>>

/** 只用 textContent 写入文本，避免把接入方数据当成 HTML。 */
export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value)
  node.append(...children)
  return node
}

export function button(attributes: Attributes, text: string, onClick: () => void): HTMLButtonElement {
  const node = element('button', { type: 'button', ...attributes }, text)
  node.addEventListener('click', onClick)
  return node
}

/**
 * 用可构造的样式表，不受网站内容安全策略（CSP）的 style-src 限制。
 * 旧浏览器没有这个接口时改用 <style>。返回移除函数。
 */
export function applyStyles(root: ShadowRoot, css: string): () => void {
  if ('adoptedStyleSheets' in root && 'replaceSync' in CSSStyleSheet.prototype) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
    return () => { root.adoptedStyleSheets = root.adoptedStyleSheets.filter((item) => item !== sheet) }
  }
  const node = element('style', {}, css)
  root.prepend(node)
  return () => node.remove()
}
