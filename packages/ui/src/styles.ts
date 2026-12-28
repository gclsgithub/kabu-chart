import type { Palette } from './theme'

export const paletteVariables = (palette: Palette): string =>
  Object.entries(palette).map(([name, value]) => `--${name}:${value}`).join(';')

export const STYLES = `
:host { display: block; height: 480px; min-width: 280px; contain: content; }
:host([hidden]) { display: none; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.root { display: flex; flex-direction: column; height: 100%; background: var(--surface); color: var(--text);
  font: 13px/1.4 system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif; font-variant-numeric: tabular-nums; }
.root[data-pseudo-fullscreen] { position: fixed; inset: 0; z-index: 2147483647;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
button { min-width: 44px; min-height: 44px; padding: 0 6px; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
button:focus-visible, .canvas:has(:focus-visible) { outline: 2px solid var(--text); outline-offset: -2px; }
.header { display: flex; align-items: center; gap: 10px; padding: 0 0 0 10px; min-height: 44px; }
.name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.quote { flex: 1; white-space: nowrap; }
.toolbar { display: flex; overflow-x: auto; border-bottom: 1px solid var(--line); scrollbar-width: none; }
.toolbar button { flex: 1 0 44px; max-width: 72px; color: var(--muted); white-space: nowrap; }
.toolbar button[aria-pressed="true"] { color: var(--text); font-weight: 700; box-shadow: inset 0 -2px var(--text); }
.plot { position: relative; flex: 1; min-height: 0; }
.canvas { position: absolute; inset: 0; z-index: 0; }
.pane-title { position: absolute; left: 0; width: 72px; text-align: left; padding-left: 8px; display: flex; align-items: flex-start;
  padding-top: 4px; font-size: 12px; font-weight: 600; }
.info { position: absolute; top: 4px; margin: 0; padding: 6px 8px; display: grid; grid-template-columns: auto auto; gap: 1px 10px;
  background: var(--surface); border: 1px solid var(--line); border-radius: 4px; font-size: 12px; pointer-events: none; }
.info[data-side="left"] { left: 4px; }
.info[data-side="right"] { right: 64px; }
.info dt { color: var(--muted); }
.info dd { margin: 0; text-align: right; white-space: nowrap; }
[data-direction="up"] { color: var(--up); }
[data-direction="down"] { color: var(--down); }
.cover { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
  background: var(--surface); text-align: center; padding: 16px; }
.notice { display: flex; flex-wrap: wrap; gap: 0 10px; align-items: center; justify-content: space-between; padding: 0 10px; min-height: 32px; border-bottom: 1px solid var(--line); font-weight: 600; }
.cover .reason { max-width: 100%; max-height: 4.2em; overflow: hidden; overflow-wrap: anywhere; color: var(--muted); font-size: 12px; }
.retry { border: 1px solid currentColor; border-radius: 4px; padding: 0 16px; }
`
