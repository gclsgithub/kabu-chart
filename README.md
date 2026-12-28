# kabu-chart

面向日本股票市场的 K 线图 Web Component。基于 [KLineChart](https://github.com/klinecharts/KLineChart)，Apache 2.0 许可。

组件不提供行情、不连接券商，也不向外发送数据。演示页使用合成数据。

## 运行

```bash
npm install
npm run dev
```

## 接入

```ts
import { defineKabuChart, type ChartDataAdapter, type KabuChartElement } from '@kabu-chart/ui'

defineKabuChart()
const adapter: ChartDataAdapter = {
  getSymbol: async (code, signal) => (await fetch(`/api/symbols/${code}`, { signal })).json(),
  getBars: async ({ code, period, before, limit, signal }) =>
    (await fetch(`/api/bars/${code}?period=${period}&before=${before ?? ''}&limit=${limit}`, { signal })).json(),
}
const chart = document.querySelector<KabuChartElement>('kabu-chart')!
chart.adapter = adapter
chart.setAttribute('symbol', '0000')
```

- 属性：`symbol`、`locale`（`ja`、`zh`、`en`）、`persist="off"`（不保存用户设置）、`extra-indicator`（第三个固定副图）。
- 事件：`kabu-issue`（加载失败、数据无效或单个指标出错）、`kabu-period-change`。
- 时间戳为 UTC 毫秒。日、周、月线使用东京时间当天 0 点。
- 成交记录：`chart.trades = [{ id, code, timestamp, side: 'buy' | 'sell', price, quantity }]`，可包含多个品种，只显示与 `symbol` 代码相同的成交。
- 信用残：适配器可选方法 `getMarginBalance(code, signal)`，返回 `[{ date, long, short }]`。`date` 是申込日（`YYYY-MM-DD`），单位为股。
- 画线按品种保存在浏览器的 `localStorage`，`persist="off"` 时不保存。
- 同一页面放多个图表时，用 `settings-key` 分别保存设置，用 `default-period` 指定首次周期，用 `sub-panes`（`0`、`1`、`2`）减少副图。同一品种的画线在各图表间保持一致。
- 面向接入方的日文说明见 [docs/integration.ja.md](docs/integration.ja.md)。
- 涨跌停价格由 `getSymbol` 的 `priceLimits` 提供，或通过 `chart.ruleTables` 传入已核对的规则表。

## 扩展

`chart.use(extension)` 加入扩展，返回移除函数。扩展可以读取当前品种、K 线和可见时间，在图表上方、右侧或图表之上的透明层（`host.layer`）放内容，在工具菜单加一项，也可以设置光标、时间范围和周期。

```ts
import type { ChartExtension } from '@kabu-chart/ui'

const lastClose: ChartExtension = {
  attach: (host) => ({
    onState: ({ bars }) => { host.statusBar.textContent = String(bars.at(-1)?.close ?? '') },
  }),
}
const remove = chart.use(lastClose)
```

- 光标和时间范围都用 `{ start, end }`（UTC 毫秒，不含 `end`）表示，可以对应到不同周期。
- `host.setCursor`、`host.showRange`、`host.setSettings` 引起的变化不会当成用户操作再次通知：光标带 `isRemote` 标记，其余两项不通知。
- `getState()` 还提供当天的规则表、涨跌停价格和行情是否中断；用户轻点主图时，`onTap` 收到对应的价格。
- 扩展抛出错误时会被移除，并发出代码为 `extension-failed` 的 `kabu-issue` 事件，图表继续工作。

## 检查

```bash
npm run typecheck
npm run coverage
npm run size
npm run e2e
npm run pack
```

`npm run pack` 在 `release/` 生成可安装的包，并像接入方一样安装、检查一遍，不会发布。

浏览器测试会自己启动演示服务，运行前请先关闭 `npm run dev`。如果不想下载 Playwright 自带的 Chromium，可以用 `CHROMIUM_PATH` 指定已安装的版本。
