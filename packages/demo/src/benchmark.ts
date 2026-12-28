import type { KabuChartElement } from '@kabu-chart/ui'

const DURATION_MS = 5000
const WHEEL_DELTA = 40
const DIRECTION_CHANGE_MS = 1000

/** 连续缩放并平移 5 秒，返回平均帧率和最慢 5% 帧的耗时。请在真机上运行。 */
export async function runBenchmark(chart: KabuChartElement, isFullLoad: boolean): Promise<string> {
  const target = chart.shadowRoot?.querySelector('.canvas canvas')
  if (!target) return '图表尚未就绪'
  const box = target.getBoundingClientRect()
  const point = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, bubbles: true, cancelable: true }
  const frames: number[] = []
  const start = performance.now()
  let previous = start
  while (previous - start < DURATION_MS) {
    const direction = Math.floor((previous - start) / DIRECTION_CHANGE_MS) % 2 === 0 ? 1 : -1
    target.dispatchEvent(new WheelEvent('wheel', { ...point, deltaY: WHEEL_DELTA * direction }))
    target.dispatchEvent(new WheelEvent('wheel', { ...point, deltaX: -WHEEL_DELTA * direction }))
    const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve))
    frames.push(now - previous)
    previous = now
  }
  const slow = frames.toSorted((a, b) => a - b)[Math.floor(frames.length * 0.95)] ?? 0
  const fps = (frames.length * 1000) / (previous - start)
  const mode = isFullLoad ? '5000 bars, 3 sub-panes' : 'partial load, not for acceptance'
  return `${mode}: ${fps.toFixed(1)} fps, p95 ${slow.toFixed(1)} ms, ${navigator.userAgent}`
}
