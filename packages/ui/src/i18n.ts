import type { PeriodId } from '@kabu-chart/core'

export const LOCALES = ['ja', 'zh', 'en'] as const
export type Locale = (typeof LOCALES)[number]

const ja = {
  'period.timeline': '分時', 'period.1m': '1分', 'period.5m': '5分', 'period.15m': '15分',
  'period.60m': '60分', 'period.1d': '日', 'period.1w': '週', 'period.1M': '月',
  'info.date': '日時', 'info.open': '始値', 'info.high': '高値', 'info.low': '安値', 'info.close': '終値',
  'info.change': '前比', 'info.amplitude': '値幅率', 'info.volume': '出来高', 'info.turnover': '回転率',
  'limit.upper': 'ストップ高', 'limit.lower': 'ストップ安',
  'action.fullscreen': '全画面', 'action.exitFullscreen': '全画面を終了', 'action.color': '配色を切り替え',
  'action.theme': '明暗を切り替え', 'action.retry': '再試行', 'action.nextIndicator': '次の指標に切り替え',
  'label.chart': '株価チャート。左右キーで移動、上下キーで拡大縮小、Escで解除', 'label.periods': '足の種類',
  'status.loading': '読み込み中', 'status.empty': 'データがありません', 'status.loadFailed': 'データを読み込めませんでした',
  'status.historyFailed': '過去データを読み込めませんでした', 'status.interrupted': '株価の更新が中断しています。最終更新',
}

export type MessageKey = keyof typeof ja

const zh: Record<MessageKey, string> = {
  'period.timeline': '分时', 'period.1m': '1分', 'period.5m': '5分', 'period.15m': '15分',
  'period.60m': '60分', 'period.1d': '日', 'period.1w': '周', 'period.1M': '月',
  'info.date': '时间', 'info.open': '开盘', 'info.high': '最高', 'info.low': '最低', 'info.close': '收盘',
  'info.change': '涨跌', 'info.amplitude': '振幅', 'info.volume': '成交量', 'info.turnover': '换手率',
  'limit.upper': '涨停', 'limit.lower': '跌停',
  'action.fullscreen': '全屏', 'action.exitFullscreen': '退出全屏', 'action.color': '切换涨跌颜色',
  'action.theme': '切换明暗', 'action.retry': '重试', 'action.nextIndicator': '切换到下一个指标',
  'label.chart': 'K线图。左右键移动，上下键缩放，Esc取消', 'label.periods': '周期',
  'status.loading': '加载中', 'status.empty': '没有数据', 'status.loadFailed': '数据加载失败',
  'status.historyFailed': '历史数据加载失败', 'status.interrupted': '行情已中断，最后更新',
}

const en: Record<MessageKey, string> = {
  'period.timeline': 'Line', 'period.1m': '1m', 'period.5m': '5m', 'period.15m': '15m',
  'period.60m': '60m', 'period.1d': 'D', 'period.1w': 'W', 'period.1M': 'M',
  'info.date': 'Time', 'info.open': 'Open', 'info.high': 'High', 'info.low': 'Low', 'info.close': 'Close',
  'info.change': 'Change', 'info.amplitude': 'Range', 'info.volume': 'Volume', 'info.turnover': 'Turnover',
  'limit.upper': 'Limit up', 'limit.lower': 'Limit down',
  'action.fullscreen': 'Full screen', 'action.exitFullscreen': 'Exit full screen', 'action.color': 'Switch up/down colors',
  'action.theme': 'Switch light/dark', 'action.retry': 'Retry', 'action.nextIndicator': 'Switch to next indicator',
  'label.chart': 'Price chart. Left/right to move, up/down to zoom, Esc to cancel', 'label.periods': 'Interval',
  'status.loading': 'Loading', 'status.empty': 'No data', 'status.loadFailed': 'Could not load data',
  'status.historyFailed': 'Could not load older data', 'status.interrupted': 'Updates interrupted. Last update',
}

export const MESSAGES: Record<Locale, Record<MessageKey, string>> = { ja, zh, en }

export function resolveLocale(value: string | null): Locale {
  const language = value?.toLowerCase().split('-')[0]
  return LOCALES.find((locale) => locale === language) ?? 'ja'
}

export const periodKey = (period: PeriodId): MessageKey => `period.${period}`
