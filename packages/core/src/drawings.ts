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

export function saveDrawings(storage: PreferenceStorage | null, code: string, drawings: readonly Drawing[]): boolean {
  if (!storage) return false
  try {
    storage.setItem(storageKey(code), JSON.stringify(drawings))
    return true
  } catch {
    return false
  }
}
