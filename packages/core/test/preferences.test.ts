import { expect, test } from 'vitest'
import { DEFAULT_PREFERENCES, loadPreferences, nextSubIndicator, savePreferences, type Preferences } from '../src'

function memoryStorage(initial: string | null = null) {
  let value = initial
  return { getItem: () => value, setItem: (_key: string, next: string) => { value = next } }
}

test('保存后可以恢复', () => {
  const storage = memoryStorage()
  const saved: Preferences = {
    period: '5m', subIndicators: ['KDJ', 'MARGIN'], mainIndicator: 'ICHIMOKU', ichimokuParams: [7, 22, 44], colorScheme: 'red-green', theme: 'dark',
  }
  expect(savePreferences(storage, saved)).toBe(true)
  expect(loadPreferences(storage)).toEqual(saved)
})

test.each(['{坏数据', 'null', '[]', '{"period":"2h","subIndicators":"VOL","theme":1,"ichimokuParams":[0,26,52]}'])('内容无效时使用默认值：%s', (text) => {
  expect(loadPreferences(memoryStorage(text))).toEqual(DEFAULT_PREFERENCES)
})

test('只替换无效的部分', () => {
  expect(loadPreferences(memoryStorage('{"period":"1w","subIndicators":["X","KDJ"]}'))).toEqual({
    ...DEFAULT_PREFERENCES, period: '1w', subIndicators: ['VOL', 'KDJ'],
  })
})

test('存储不可用时不抛出错误', () => {
  const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('full') } }
  expect(loadPreferences(broken)).toEqual(DEFAULT_PREFERENCES)
  expect(savePreferences(broken, DEFAULT_PREFERENCES)).toBe(false)
  expect(savePreferences(null, DEFAULT_PREFERENCES)).toBe(false)
})

test('副图指标循环切换', () => {
  expect(nextSubIndicator('VOL')).toBe('MACD')
  expect(nextSubIndicator('OBV')).toBe('MARGIN')
  expect(nextSubIndicator('MARGIN')).toBe('VOL')
})

test('不同图表的设置分开保存，未保存过时使用指定周期', () => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  savePreferences(storage, { ...DEFAULT_PREFERENCES, period: '5m' }, 'grid-1')
  expect(loadPreferences(storage, 'grid-1', '1w').period).toBe('5m')
  expect(loadPreferences(storage, 'grid-2', '1w').period).toBe('1w')
  expect(loadPreferences(storage).period).toBe('1d')
  expect(loadPreferences(memoryStorage('{坏数据'), 'grid-2', '1w').period).toBe('1w')
})
