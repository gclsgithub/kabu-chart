// @vitest-environment jsdom
import type { Chart, OverlayCreate } from 'klinecharts'
import { expect, test, vi } from 'vitest'
import { OverlayLayer } from '../src/overlay-layer'

type Item = Record<string, unknown> & { id: string; groupId: string; points: { timestamp?: number; dataIndex?: number }[]; currentStep: number; visible: boolean }

/** 只模拟 OverlayLayer 用到的行为 */
function setup(timestamps: readonly number[]) {
  let items: Item[] = []
  let bars = timestamps.map((timestamp) => ({ timestamp, low: 1, high: 2 }))
  const matches = (item: Item, { id, groupId }: { id?: string; groupId?: string }) => (id ? item.id === id : item.groupId === groupId)
  const chart = {
    getDataList: () => bars,
    getOverlays: (filter: object) => items.filter((item) => matches(item, filter)),
    createOverlay: (input: OverlayCreate | OverlayCreate[]) => {
      for (const create of [input].flat()) {
        const points = (create.points ?? []) as Item['points']
        items = [...items, { ...create, id: `o${items.length}`, points, visible: true, currentStep: points.length > 0 ? -1 : 1 } as Item]
      }
      return items.at(-1)?.id
    },
    overrideOverlay: ({ id, ...change }: { id: string }) => { items = items.map((item) => (item.id === id ? { ...item, ...change } : item)) },
    removeOverlay: (filter: object) => {
      const removed = items.filter((item) => matches(item, filter))
      for (const overlay of removed) (overlay.onRemoved as ((event: object) => void) | undefined)?.({ overlay })
      items = items.filter((item) => !removed.includes(item))
    },
  }
  const events = { onDrawingsChange: vi.fn(), onSelect: vi.fn(), onRange: vi.fn(), onTrade: vi.fn() }
  const layer = new OverlayLayer(chart as unknown as Chart, events)
  return { layer, events, items: () => items, setBars: (next: readonly number[]) => { bars = next.map((timestamp) => ({ timestamp, low: 1, high: 2 })) } }
}
const segment = { tool: 'segment', points: [{ timestamp: 5, value: 1 }, { timestamp: 20, value: 2 }] } as const
const horizontal = { tool: 'horizontalStraightLine', points: [{ timestamp: 5, value: 1 }] } as const

test('端点早于已加载历史的斜线先隐藏，加载后显示', () => {
  const { layer, items, setBars } = setup([10, 20])
  layer.setDrawings([segment, horizontal])
  layer.syncDrawings()
  expect(items().map(({ visible }) => visible)).toEqual([false, true])
  setBars([5, 10, 20])
  layer.syncDrawings()
  expect(items().map(({ visible }) => visible)).toEqual([true, true])
})

test('程序替换画线不触发保存，用户删除时保存其余画线', () => {
  const { layer, events, items } = setup([1])
  layer.setDrawings([segment, horizontal])
  layer.setDrawings([segment, horizontal])
  expect(events.onDrawingsChange).not.toHaveBeenCalled()
  layer.removeDrawing(items()[0]!.id)
  expect(events.onDrawingsChange).toHaveBeenCalledWith([horizontal])
})

test('取消只移除未完成的画线', () => {
  const { layer, items } = setup([1])
  layer.setDrawings([segment])
  layer.startDrawing('segment')
  expect(items()).toHaveLength(2)
  layer.cancel()
  expect(items()).toHaveLength(1)
  expect(layer.pending).toBeNull()
})

type Handler = (event: object) => void
const fire = (overlay: Item, name: string, extra = {}) => (overlay[name] as Handler)({ overlay, ...extra })

test('绘制过程中点击不算选中；完成后每次点击都能打开', () => {
  const { layer, events, items } = setup([1])
  layer.startDrawing('segment')
  const overlay = items()[0]!
  fire(overlay, 'onClick')
  expect(events.onSelect).not.toHaveBeenCalled()
  fire(overlay, 'onDrawEnd')
  fire(overlay, 'onClick')
  fire(overlay, 'onClick')
  expect(events.onSelect.mock.calls).toEqual([[overlay.id], [overlay.id]])
})

test('端点不能超过最后一根 K 线', () => {
  const { layer, items } = setup([10, 20, 30])
  layer.startDrawing('segment')
  const overlay = items()[0]!
  overlay.points = [{ timestamp: 10, dataIndex: 0 }, { timestamp: 50, dataIndex: 4 }]
  fire(overlay, 'onDrawing')
  expect(overlay.points).toEqual([{ timestamp: 10, dataIndex: 0 }, { timestamp: 30, dataIndex: 2 }])
})

test('整条线拖过最后一根时整体退回，形状不变', () => {
  const { layer, items } = setup([10, 20, 30])
  layer.startDrawing('segment')
  const overlay = items()[0]!
  overlay.points = [{ timestamp: 20, dataIndex: 1 }, { timestamp: 40, dataIndex: 3 }]
  fire(overlay, 'onPressedMoving', { figure: { type: 'line' } })
  expect(overlay.points).toEqual([{ timestamp: 10, dataIndex: 0 }, { timestamp: 30, dataIndex: 2 }])
})

const at = (timestamp: number, value = 0) => ({ timestamp, value })

test('键盘先后选两点得到区间，未开始时忽略', () => {
  const { layer, events } = setup([1, 2])
  layer.pickPoint(at(1), '#000000')
  layer.startRange('#000000')
  layer.pickPoint(at(2), '#000000')
  expect(events.onRange).not.toHaveBeenCalled()
  layer.pickPoint(at(1), '#000000')
  expect(events.onRange).toHaveBeenCalledWith({ start: 2, end: 1 })
  expect(layer.pending).toBeNull()
})

test('键盘选够点数后完成画线，取消后重新计数', () => {
  const { layer, events, items } = setup([1, 2])
  layer.startDrawing('segment')
  layer.pickPoint(at(1, 10), '#000000')
  layer.cancel()
  layer.startDrawing('segment')
  layer.pickPoint(at(1, 10), '#000000')
  expect(events.onDrawingsChange).not.toHaveBeenCalled()
  layer.pickPoint(at(2, 20), '#000000')
  expect(events.onDrawingsChange).toHaveBeenCalledWith([{ tool: 'segment', points: [at(1, 10), at(2, 20)] }])
  expect(items()).toHaveLength(1)
  // 选中刚画的线，键盘可以直接删除
  expect(events.onSelect).toHaveBeenLastCalledWith(items()[0]!.id)
})
