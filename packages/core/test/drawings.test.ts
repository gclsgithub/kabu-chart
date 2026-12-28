import { expect, test } from 'vitest'
import { loadDrawings, saveDrawings, type Drawing } from '../src'

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}
const line: Drawing = { tool: 'segment', points: [{ timestamp: 1, value: 2 }, { timestamp: 3, value: 4 }] }

test('按品种分别保存', () => {
  const storage = memoryStorage()
  expect(saveDrawings(storage, 'A', [line])).toBe(true)
  expect(loadDrawings(storage, 'A')).toEqual([line])
  expect(loadDrawings(storage, 'B')).toEqual([])
})

test('忽略损坏的条目，保留其余', () => {
  const items = [line, null, { tool: 'x', points: [] }, { tool: 'segment', points: [{ timestamp: 1, value: 2 }] }, { tool: 'segment', points: [null, null] }]
  expect(loadDrawings(memoryStorage({ 'kabu-chart:drawings:A': JSON.stringify(items) }), 'A')).toEqual([line])
  expect(loadDrawings(memoryStorage({ 'kabu-chart:drawings:A': '{坏' }), 'A')).toEqual([])
  expect(loadDrawings(memoryStorage({ 'kabu-chart:drawings:A': '{}' }), 'A')).toEqual([])
})

test('存储不可用时不抛出错误', () => {
  const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('full') } }
  expect(loadDrawings(broken, 'A')).toEqual([])
  expect(saveDrawings(broken, 'A', [line])).toBe(false)
  expect(saveDrawings(null, 'A', [line])).toBe(false)
})
