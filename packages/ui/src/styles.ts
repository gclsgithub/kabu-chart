import type { Palette } from './theme'

export const paletteVariables = (palette: Palette): string =>
  Object.entries(palette).map(([name, value]) => `--${name}:${value}`).join(';')

export const STYLES = `
:host { display: block; height: 480px; min-width: 280px; contain: content; }
:host([hidden]) { display: none; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.root { display: flex; flex-direction: column; height: 100%; overflow: hidden auto; background: var(--surface); color: var(--text);
  font: 13px/1.4 system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif; font-variant-numeric: tabular-nums; }
.root[data-pseudo-fullscreen] { position: fixed; inset: 0; z-index: 2147483647;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
button { min-width: 44px; min-height: 44px; padding: 0 6px; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
button:focus-visible, .canvas:has(:focus-visible) { outline: 2px solid var(--text); outline-offset: -2px; }
/* 高度不够时整体滚动，不压缩按钮和图表 */
.root > :not(.plot) { flex-shrink: 0; }
.header { display: flex; align-items: center; gap: 10px; padding: 0 0 0 10px; min-height: 44px; }
.name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.quote { flex: 1; white-space: nowrap; }
.toolbar { display: flex; overflow-x: auto; border-bottom: 1px solid var(--line); scrollbar-width: none; }
.toolbar button { flex: 1 0 44px; max-width: 72px; color: var(--muted); white-space: nowrap; }
.toolbar button[aria-pressed="true"] { color: var(--text); font-weight: 700; box-shadow: inset 0 -2px var(--text); }
.plot { position: relative; flex: 1 0 220px; display: flex; container-type: inline-size; }
.stage { position: relative; flex: 1; min-width: 0; }
.sides { display: flex; }
.side { border-left: 1px solid var(--line); }
.strip { border-bottom: 1px solid var(--line); }
.side:empty, .strip:empty { display: none; }
.canvas { position: absolute; inset: 0; z-index: 0; }
.layers, .layer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.pane-title { position: absolute; left: 0; width: 72px; text-align: left; padding-left: 8px; display: flex; align-items: flex-start;
  padding-top: 4px; font-size: 12px; font-weight: 600; }
.info { position: absolute; top: 4px; margin: 0; padding: 6px 8px; display: grid; grid-template-columns: auto auto; gap: 1px 10px;
  background: var(--surface); border: 1px solid var(--line); border-radius: 4px; font-size: 12px; pointer-events: none; }
.info[data-side="left"] { left: 4px; }
.info[data-side="right"] { right: 64px; }
.info[data-compact] .average { display: none; }
.info dt { color: var(--muted); }
.info dd { margin: 0; text-align: right; white-space: nowrap; }
[data-direction="up"] { color: var(--up); }
[data-direction="down"] { color: var(--down); }
.menu { position: absolute; top: 0; right: 0; z-index: 2; width: min(300px, 100%); max-height: 100%; overflow-y: auto; display: grid;
  grid-template-columns: 1fr 1fr; background: var(--surface); border: 1px solid var(--line); border-radius: 0 0 0 6px; }
.menu button { text-align: left; padding: 0 10px; }
.menu button[aria-pressed="true"] { font-weight: 700; box-shadow: inset 3px 0 var(--accent); }
.menu button:disabled { color: var(--muted); opacity: .6; cursor: default; }
.params { grid-column: 1 / -1; display: flex; gap: 8px; padding: 4px 10px 8px; }
.params label { flex: 1; color: var(--muted); font-size: 12px; }
.params input { width: 100%; min-height: 44px; font: inherit; font-size: 16px; color: var(--text); background: var(--surface);
  border: 1px solid var(--line); border-radius: 4px; padding: 0 6px; }
.params input[aria-invalid="true"] { border: 2px solid var(--up); }
.detail { position: absolute; left: 4px; bottom: calc(100% - var(--sub-top, 100%) + 4px); z-index: 1; max-width: calc(100% - 72px); max-height: 60%;
  overflow-y: auto; background: var(--surface); border: 1px solid var(--accent); border-radius: 4px; font-size: 12px; }
.detail-head { display: flex; align-items: center; gap: 8px; padding-left: 8px; }
.detail-head strong { flex: 1; }
.detail dl { display: grid; grid-template-columns: auto auto; gap: 1px 10px; margin: 0; padding: 0 8px 6px; }
.detail dt { color: var(--muted); }
.detail dd { margin: 0; text-align: right; }
.cover { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
  background: var(--surface); text-align: center; padding: 16px; }
.notice { display: flex; flex-wrap: wrap; gap: 0 10px; align-items: center; justify-content: space-between; padding: 0 10px; min-height: 32px; border-bottom: 1px solid var(--line); font-weight: 600; }
.cover .reason { max-width: 100%; max-height: 4.2em; overflow: hidden; overflow-wrap: anywhere; color: var(--muted); font-size: 12px; }
.retry { border: 1px solid currentColor; border-radius: 4px; padding: 0 16px; }
`
