import { expect, test } from 'vitest'
import { visibleSessionLines, type SessionLine } from '../src/session-lines'

/** 每天一条换日线，中间一条午休线 */
const linesOf = (days: number, spacing: number): readonly SessionLine[] => Array.from({ length: days }, (_, day) => [
  { x: day * spacing, boundary: 'day' as const }, { x: (day + 0.5) * spacing, boundary: 'lunch' as const },
]).flat()

test('间距足够时显示换日和午休', () => {
  expect(visibleSessionLines(linesOf(5, 120))).toHaveLength(10)
})

test('较密时只保留换日', () => {
  const lines = visibleSessionLines(linesOf(20, 45))
  expect(lines).toHaveLength(20)
  expect(lines.every(({ boundary }) => boundary === 'day')).toBe(true)
})

test('太密时全部不画', () => {
  expect(visibleSessionLines(linesOf(80, 12))).toEqual([])
})

test('画面里不到两天时全部显示', () => {
  const lines: readonly SessionLine[] = [{ x: 10, boundary: 'lunch' }, { x: 300, boundary: 'day' }]
  expect(visibleSessionLines(lines)).toEqual(lines)
  expect(visibleSessionLines([])).toEqual([])
})
