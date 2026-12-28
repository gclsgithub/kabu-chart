import { defineKabuChart, type KabuChartElement } from '@kabu-chart/ui'
import { runBenchmark } from './benchmark'
import { createDemoAdapter, DEMO_TRADES } from './demo-adapter'

defineKabuChart()

const params = new URLSearchParams(location.search)
const count = (name: string): number => Math.max(0, Number(params.get(name)) || 0)
const adapter = createDemoAdapter({
  delayMs: count('delay'), failFirst: count('failFirst'), failHistory: count('failHistory'), isLive: params.get('live') !== 'off',
  isBenchmark: params.has('bench'),
})

const chart = document.querySelector<KabuChartElement>('kabu-chart')!
const locale = params.get('locale') ?? 'ja'
chart.setAttribute('locale', locale)
document.querySelector<HTMLSelectElement>('#locale')!.value = locale
if (params.has('bench')) chart.setAttribute('extra-indicator', 'KDJ')
chart.trades = DEMO_TRADES
chart.adapter = adapter

document.querySelector('#symbol')!.addEventListener('change', (event) => {
  chart.setAttribute('symbol', (event.target as HTMLSelectElement).value)
})
document.querySelector('#locale')!.addEventListener('change', (event) => {
  chart.setAttribute('locale', (event.target as HTMLSelectElement).value)
})
document.querySelector('#interrupt')!.addEventListener('click', () => adapter.interrupt())
document.querySelector('#benchmark')!.addEventListener('click', async () => {
  const output = document.querySelector('#result')!
  output.textContent = '…'
  output.textContent = await runBenchmark(chart, params.has('bench'))
})
