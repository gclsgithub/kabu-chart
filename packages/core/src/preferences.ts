import { DEFAULT_ICHIMOKU, isIchimokuParams, type IchimokuParams } from './ichimoku'
import { PERIODS, type PeriodId } from './types'

export const SUB_INDICATORS = ['VOL', 'MACD', 'KDJ', 'RSI', 'WR', 'OBV', 'MARGIN'] as const
export type SubIndicator = (typeof SUB_INDICATORS)[number]
export const MAIN_INDICATORS = ['MA', 'ICHIMOKU'] as const
export type MainIndicator = (typeof MAIN_INDICATORS)[number]
export const COLOR_SCHEMES = ['red-blue', 'red-green', 'green-red'] as const
export type ColorScheme = (typeof COLOR_SCHEMES)[number]
export const THEMES = ['light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

export interface Preferences {
  readonly period: PeriodId
  readonly subIndicators: readonly [SubIndicator, SubIndicator]
  readonly mainIndicator: MainIndicator
  readonly ichimokuParams: IchimokuParams
  readonly colorScheme: ColorScheme
  readonly theme: Theme
}

export const DEFAULT_PREFERENCES: Preferences = {
  period: '1d',
  subIndicators: ['VOL', 'MACD'],
  mainIndicator: 'MA',
  ichimokuParams: DEFAULT_ICHIMOKU,
  colorScheme: 'red-blue',
  theme: 'light',
}

export type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>
const STORAGE_KEY = 'kabu-chart:preferences'

function pick<T extends string>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback
}

const storageKey = (scope: string): string => (scope ? `${STORAGE_KEY}:${scope}` : STORAGE_KEY)

/**
 * 存储不可用或内容损坏时返回默认值，不影响看图。
 * scope 用来让同一页面的多个图表分别保存设置。
 */
export function loadPreferences(
  storage: PreferenceStorage | null, scope = '', defaultPeriod: PeriodId = DEFAULT_PREFERENCES.period,
): Preferences {
  try {
    const saved = JSON.parse(storage?.getItem(storageKey(scope)) ?? '{}') as Record<string, unknown> | null
    const subs = Array.isArray(saved?.subIndicators) ? saved.subIndicators : []
    const [first, second] = DEFAULT_PREFERENCES.subIndicators
    return {
      period: pick(PERIODS, saved?.period, defaultPeriod),
      subIndicators: [pick(SUB_INDICATORS, subs[0], first), pick(SUB_INDICATORS, subs[1], second)],
      mainIndicator: pick(MAIN_INDICATORS, saved?.mainIndicator, DEFAULT_PREFERENCES.mainIndicator),
      ichimokuParams: isIchimokuParams(saved?.ichimokuParams) ? saved.ichimokuParams : DEFAULT_ICHIMOKU,
      colorScheme: pick(COLOR_SCHEMES, saved?.colorScheme, DEFAULT_PREFERENCES.colorScheme),
      theme: pick(THEMES, saved?.theme, DEFAULT_PREFERENCES.theme),
    }
  } catch {
    return { ...DEFAULT_PREFERENCES, period: defaultPeriod }
  }
}

/** 返回是否保存成功。隐私模式或空间不足时为 false。 */
export function savePreferences(storage: PreferenceStorage | null, preferences: Preferences, scope = ''): boolean {
  if (!storage) return false
  try {
    storage.setItem(storageKey(scope), JSON.stringify(preferences))
    return true
  } catch {
    return false
  }
}

export function nextSubIndicator(current: SubIndicator): SubIndicator {
  const index = SUB_INDICATORS.indexOf(current)
  return SUB_INDICATORS[(index + 1) % SUB_INDICATORS.length] ?? 'VOL'
}
