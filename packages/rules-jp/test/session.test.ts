import { expect, test } from 'vitest'
import { sessionBoundary, sessionPhaseAt, tokyoDate } from '../src'

const tokyo = (text: string): number => Date.parse(`${text}:00+09:00`)

test.each([
  ['2026-12-25T08:59', 'closed'],
  ['2026-12-25T09:00', 'morning'],
  ['2026-12-25T11:29', 'morning'],
  ['2026-12-25T11:30', 'lunch'],
  ['2026-12-25T12:30', 'afternoon'],
  ['2026-12-25T15:24', 'afternoon'],
  ['2026-12-25T15:25', 'pre-closing'],
  ['2026-12-25T15:30', 'closed'],
  ['2026-12-26T10:00', 'closed'],
])('%s 属于 %s', (time, phase) => {
  expect(sessionPhaseAt(tokyo(time))).toBe(phase)
})

test('东京日期不受 UTC 跨日影响', () => {
  expect(tokyoDate(tokyo('2026-12-25T00:00'))).toBe('2026-12-25')
  expect(tokyoDate(tokyo('2026-12-25T23:59'))).toBe('2026-12-25')
})

test('识别午休和跨日边界', () => {
  expect(sessionBoundary(tokyo('2026-12-25T11:29'), tokyo('2026-12-25T12:30'))).toBe('lunch')
  expect(sessionBoundary(tokyo('2026-12-25T11:00'), tokyo('2026-12-25T12:30'))).toBe('lunch')
  expect(sessionBoundary(tokyo('2026-12-25T11:30'), tokyo('2026-12-25T12:30'))).toBe('lunch')
  expect(sessionBoundary(tokyo('2026-12-25T11:00'), tokyo('2026-12-25T12:00'))).toBe('lunch')
  expect(sessionBoundary(tokyo('2026-12-25T12:00'), tokyo('2026-12-25T13:00'))).toBe('none')
  expect(sessionBoundary(tokyo('2026-12-25T15:29'), tokyo('2026-12-28T09:00'))).toBe('day')
  expect(sessionBoundary(tokyo('2026-12-25T09:00'), tokyo('2026-12-25T09:01'))).toBe('none')
})
