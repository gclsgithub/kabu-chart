# kabu-chart 導入ガイド

日本株向けのローソク足チャートです。標準の Web Component なので、フレームワークを問わず利用できます。株価は提供せず、外部にデータを送信しません。

## インストール

npm には未公開です。`npm run pack` で作成した3つのファイルを指定してください。KLineChart 10.1.1 は自動で入ります。

```bash
npm install ./kabu-chart-rules-jp-0.1.0.tgz ./kabu-chart-core-0.1.0.tgz ./kabu-chart-ui-0.1.0.tgz
```

ES modules と TypeScript の `moduleResolution: "Bundler"` に対応したビルド環境が必要です。

## 最小の例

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

## データの条件

| 項目 | 条件 |
|---|---|
| 時刻 | UTC ミリ秒。日足・週足・月足は東京時間の0時 |
| 並び順 | 古い順。`before` より前の足だけを返す |
| 調整 | 株価と出来高は同じ基準で調整し、`adjusted` で示す |
| 不正な足 | 表示せず、`kabu-issue` で通知する |

任意のメソッドは次のとおりです。ない場合は該当する表示だけが省略されます。

| メソッド | 用途 |
|---|---|
| `subscribeBar` | リアルタイム更新。配信が止まったら `onStatus('interrupted')`、復旧したら `onStatus('live')` を呼ぶ |
| `getMarginBalance` | 信用残 |
| `getFloatShares` | 売買回転率 |

## 呼値と値幅制限

呼値と制限値幅の表は同梱していません。JPX の公式資料で確認した表を `chart.ruleTables` に渡してください。`source` に出典の URL と確認日を記録します。当日の値幅が臨時に拡大された場合は、`getSymbol` の `priceLimits` が優先されます。

## 属性とイベント

| 名前 | 内容 |
|---|---|
| `symbol` | 銘柄コード |
| `locale` | `ja`（既定）、`zh`、`en` |
| `persist="off"` | 利用者の設定と描画を保存しない |
| `default-period`、`sub-panes`、`settings-key`、`extra-indicator` | 初期の足、副チャート数、保存先の区別、固定の副チャート |
| `kabu-period-change` | 利用者が足を切り替えた |
| `kabu-issue` | 読み込みの失敗、不正なデータなど |

## セキュリティ

- 受け取った文字列は HTML として解釈しません。
- `style-src 'self'` のコンテンツセキュリティポリシーで動作します。`adoptedStyleSheets` がない古いブラウザでは `<style>` を使うため、`'unsafe-inline'` が必要です。
- 保存先は `localStorage` だけです。設定と描画を保存し、株価や注文は保存しません。

## 確認済みの環境

自動テストは Chromium（パソコンとスマートフォンの画面サイズ）で実施しています。Safari、Firefox、実機は未確認です。性能の記録は [performance.md](performance.md) をご覧ください。

## ライセンス

Apache License 2.0 です。再配布するときは `LICENSE` と `NOTICE` を含めてください。
