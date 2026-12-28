import type { PreferenceStorage } from './preferences'

export const DRAWING_TOOLS = ['segment', 'horizontalStraightLine', 'parallelStraightLine', 'fibonacciLine'] as const
export type DrawingTool = (typeof DRAWING_TOOLS)[number]

export interface DrawingPoint {
  readonly timestamp: number
  readonly value: number
}
export interface Drawing {
  readonly tool: DrawingTool
  readonly points: readonly DrawingPoint[]
}

/** 每种工具需要的点数 */
export const DRAWING_POINT_COUNTS: Record<DrawingTool, number> = {
  segment: 2, horizontalStraightLine: 1, parallelStraightLine: 3, fibonacciLine: 2,
}
const storageKey = (code: string): string => `kabu-chart:drawings:${code}`

export function toDrawing(tool: unknown, points: unknown): Drawing | null {
  const name = DRAWING_TOOLS.find((item) => item === tool)
  if (!name || !Array.isArray(points) || points.length !== DRAWING_POINT_COUNTS[name]) return null
  if (!points.every((point) => Number.isFinite(point?.timestamp) && Number.isFinite(point?.value))) return null
  return { tool: name, points: points.map(({ timestamp, value }: DrawingPoint) => ({ timestamp, value })) }
}

/** 逐条忽略损坏的内容。 */
export function loadDrawings(storage: PreferenceStorage | null, code: string): readonly Drawing[] {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(storageKey(code)) ?? '[]')
    if (!Array.isArray(saved)) return []
    return saved.flatMap((item) => toDrawing(item?.tool, item?.points) ?? [])
  } catch {
    return []
  }
}

type DrawingListener = (code: string, drawings: readonly Drawing[]) => void
const listeners = new Set<DrawingListener>()

/** 同一页面里其他图表保存画线时通知，避免同一品种的两个图表互相覆盖。 */
export function watchDrawings(listener: DrawingListener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** origin 是保存方自己的监听函数，不会通知它。 */
export function saveDrawings(
  storage: PreferenceStorage | null, code: string, drawings: readonly Drawing[], origin?: DrawingListener,
): boolean {
  if (!storage) return false
  try {
    storage.setItem(storageKey(code), JSON.stringify(drawings))
  } catch {
    return false
  }
  for (const listener of listeners) if (listener !== origin) listener(code, drawings)
  return true
}
