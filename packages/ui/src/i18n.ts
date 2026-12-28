import type { PeriodId } from '@kabu-chart/core'

export const LOCALES = ['ja', 'zh', 'en'] as const
export type Locale = (typeof LOCALES)[number]

const ja = {
  'period.timeline': '分時', 'period.1m': '1分', 'period.5m': '5分', 'period.15m': '15分',
  'period.60m': '60分', 'period.1d': '日', 'period.1w': '週', 'period.1M': '月',
  'info.date': '日時', 'info.open': '始値', 'info.high': '高値', 'info.low': '安値', 'info.close': '終値',
  'info.change': '前比', 'info.amplitude': '値幅率', 'info.volume': '出来高', 'info.turnover': '回転率',
  'limit.upper': 'ストップ高', 'limit.lower': 'ストップ安',
  'action.tools': 'ツール', 'action.range': '区間統計', 'action.close': '閉じる', 'action.delete': '削除',
  'action.clearDrawings': '描画をすべて削除', 'action.confirmClear': 'もう一度押すと削除',
  'main.MA': '移動平均線', 'main.ICHIMOKU': '一目均衡表', 'param.tenkan': '転換', 'param.kijun': '基準', 'param.senkou': '先行2',
  'ichimoku.tenkan': '転換', 'ichimoku.kijun': '基準', 'ichimoku.senkouA': '先行1', 'ichimoku.senkouB': '先行2', 'ichimoku.chikou': '遅行',
  'draw.segment': 'トレンドライン', 'draw.horizontalStraightLine': '水平線', 'draw.parallelStraightLine': '平行線', 'draw.fibonacciLine': 'フィボナッチ',
  'detail.drawing': '描画を選択中', 'hint.range': '始点と終点を選んでください', 'hint.draw': 'チャート上の点を選んでください',
  'range.period': '期間', 'range.count': '本数', 'trade.buy': '買', 'trade.sell': '売',
  'indicator.MARGIN': '信用残', 'margin.long': '買残', 'margin.short': '売残', 'margin.ratio': '倍率', 'margin.date': '申込日',
  'indicator.failed': '表示できません',
  'action.fullscreen': '全画面', 'action.exitFullscreen': '全画面を終了', 'action.color': '配色を切り替え',
  'action.theme': '明暗を切り替え', 'action.retry': '再試行', 'action.nextIndicator': '次の指標に切り替え',
  'label.chart': '株価チャート。左右キーで移動、上下キーで拡大縮小、Enterで点を選択、Escで解除', 'label.periods': '足の種類',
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
  'action.tools': '工具', 'action.range': '区间统计', 'action.close': '关闭', 'action.delete': '删除',
  'action.clearDrawings': '删除全部画线', 'action.confirmClear': '再按一次确认删除',
  'main.MA': '均线', 'main.ICHIMOKU': '一目均衡表', 'param.tenkan': '转换', 'param.kijun': '基准', 'param.senkou': '先行2',
  'ichimoku.tenkan': '转换', 'ichimoku.kijun': '基准', 'ichimoku.senkouA': '先行1', 'ichimoku.senkouB': '先行2', 'ichimoku.chikou': '迟行',
  'draw.segment': '趋势线', 'draw.horizontalStraightLine': '水平线', 'draw.parallelStraightLine': '平行线', 'draw.fibonacciLine': '黄金分割',
  'detail.drawing': '已选中画线', 'hint.range': '请选择起点和终点', 'hint.draw': '请在图上选点',
  'range.period': '区间', 'range.count': '根数', 'trade.buy': '买', 'trade.sell': '卖',
  'indicator.MARGIN': '信用残', 'margin.long': '买残', 'margin.short': '卖残', 'margin.ratio': '倍率', 'margin.date': '申込日',
  'indicator.failed': '无法显示',
  'action.fullscreen': '全屏', 'action.exitFullscreen': '退出全屏', 'action.color': '切换涨跌颜色',
  'action.theme': '切换明暗', 'action.retry': '重试', 'action.nextIndicator': '切换到下一个指标',
  'label.chart': 'K线图。左右键移动，上下键缩放，Enter选点，Esc取消', 'label.periods': '周期',
  'status.loading': '加载中', 'status.empty': '没有数据', 'status.loadFailed': '数据加载失败',
  'status.historyFailed': '历史数据加载失败', 'status.interrupted': '行情已中断，最后更新',
}

const en: Record<MessageKey, string> = {
  'period.timeline': 'Line', 'period.1m': '1m', 'period.5m': '5m', 'period.15m': '15m',
  'period.60m': '60m', 'period.1d': 'D', 'period.1w': 'W', 'period.1M': 'M',
  'info.date': 'Time', 'info.open': 'Open', 'info.high': 'High', 'info.low': 'Low', 'info.close': 'Close',
  'info.change': 'Change', 'info.amplitude': 'Range', 'info.volume': 'Volume', 'info.turnover': 'Turnover',
  'limit.upper': 'Limit up', 'limit.lower': 'Limit down',
  'action.tools': 'Tools', 'action.range': 'Range stats', 'action.close': 'Close', 'action.delete': 'Delete',
  'action.clearDrawings': 'Delete all drawings', 'action.confirmClear': 'Press again to delete',
  'main.MA': 'Moving average', 'main.ICHIMOKU': 'Ichimoku', 'param.tenkan': 'Tenkan', 'param.kijun': 'Kijun', 'param.senkou': 'Senkou B',
  'ichimoku.tenkan': 'Tenkan', 'ichimoku.kijun': 'Kijun', 'ichimoku.senkouA': 'Span A', 'ichimoku.senkouB': 'Span B', 'ichimoku.chikou': 'Chikou',
  'draw.segment': 'Trend line', 'draw.horizontalStraightLine': 'Horizontal line', 'draw.parallelStraightLine': 'Parallel lines', 'draw.fibonacciLine': 'Fibonacci',
  'detail.drawing': 'Drawing selected', 'hint.range': 'Pick a start and an end', 'hint.draw': 'Pick points on the chart',
  'range.period': 'Range', 'range.count': 'Bars', 'trade.buy': 'B', 'trade.sell': 'S',
  'indicator.MARGIN': 'Margin', 'margin.long': 'Long', 'margin.short': 'Short', 'margin.ratio': 'Ratio', 'margin.date': 'As of',
  'indicator.failed': 'Unavailable',
  'action.fullscreen': 'Full screen', 'action.exitFullscreen': 'Exit full screen', 'action.color': 'Switch up/down colors',
  'action.theme': 'Switch light/dark', 'action.retry': 'Retry', 'action.nextIndicator': 'Switch to next indicator',
  'label.chart': 'Price chart. Left/right to move, up/down to zoom, Enter to pick a point, Esc to cancel', 'label.periods': 'Interval',
  'status.loading': 'Loading', 'status.empty': 'No data', 'status.loadFailed': 'Could not load data',
  'status.historyFailed': 'Could not load older data', 'status.interrupted': 'Updates interrupted. Last update',
}

export const MESSAGES: Record<Locale, Record<MessageKey, string>> = { ja, zh, en }

export function resolveLocale(value: string | null): Locale {
  const language = value?.toLowerCase().split('-')[0]
  return LOCALES.find((locale) => locale === language) ?? 'ja'
}

export const periodKey = (period: PeriodId): MessageKey => `period.${period}`
