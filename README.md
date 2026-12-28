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
- 涨跌停价格由 `getSymbol` 的 `priceLimits` 提供，或通过 `chart.ruleTables` 传入已核对的规则表。

## 检查

```bash
npm run typecheck
npm run coverage
npm run size
npm run e2e
```

浏览器测试会自己启动演示服务，运行前请先关闭 `npm run dev`。如果不想下载 Playwright 自带的 Chromium，可以用 `CHROMIUM_PATH` 指定已安装的版本。
