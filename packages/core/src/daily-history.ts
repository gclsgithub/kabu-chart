import type { Bar, ChartDataAdapter } from './types'
import { validateBars } from './validate'

const PAGE_SIZE = 1000

/** 从最新往回取日线，最多 maxCount 根，按时间升序返回。无效的 K 线被跳过并上报。 */
export async function loadDailyBars(
  adapter: ChartDataAdapter,
  code: string,
  maxCount: number,
  signal: AbortSignal,
  onProblems: (problems: readonly string[]) => void = () => undefined,
): Promise<readonly Bar[]> {
  let loaded: readonly Bar[] = []
  let before: number | null = null
  while (loaded.length < maxCount) {
    const page = await adapter.getBars({ code, period: '1d', before, limit: Math.min(PAGE_SIZE, maxCount - loaded.length), signal })
    signal.throwIfAborted()
    const { bars, problems } = validateBars(page.bars, before)
    if (problems.length > 0) onProblems(problems)
    loaded = [...bars, ...loaded]
    const oldest = bars[0]
    if (!oldest || !page.hasMore) break
    before = oldest.timestamp
  }
  return loaded.slice(-maxCount)
}
