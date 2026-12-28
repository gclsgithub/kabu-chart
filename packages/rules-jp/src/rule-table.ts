import type { RuleTable } from './types'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function boundsProblem(name: string, bounds: readonly (number | null)[]): string | null {
  if (bounds.length === 0) return `${name}: 表格为空`
  if (bounds.at(-1) !== null) return `${name}: 最后一行必须没有上限`
  const finite = bounds.slice(0, -1)
  const ascending = finite.every((value, index) => {
    if (value === null || !(value > 0)) return false
    const previous = finite[index - 1]
    return index === 0 || (previous != null && value > previous)
  })
  return ascending ? null : `${name}: 价格区间必须递增`
}

function valuesProblem(name: string, values: readonly number[]): string | null {
  return values.every((value) => Number.isFinite(value) && value > 0) ? null : `${name}: 数值必须大于 0`
}

/** 返回全部问题；空数组表示有效。 */
export function findRuleTableProblems(table: RuleTable): string[] {
  const { standard, topix500 } = table.ticks
  return [
    DATE_PATTERN.test(table.effectiveFrom) ? null : 'effectiveFrom: 日期格式必须是 YYYY-MM-DD',
    DATE_PATTERN.test(table.source.checkedOn) ? null : 'source.checkedOn: 日期格式必须是 YYYY-MM-DD',
    table.source.url.startsWith('https://') ? null : 'source.url: 必须是 https 网址',
    boundsProblem('ticks.standard', standard.map((row) => row.upTo)),
    boundsProblem('ticks.topix500', topix500.map((row) => row.upTo)),
    boundsProblem('limits', table.limits.map((row) => row.below)),
    valuesProblem('ticks.standard', standard.map((row) => row.tick)),
    valuesProblem('ticks.topix500', topix500.map((row) => row.tick)),
    valuesProblem('limits', table.limits.map((row) => row.limit)),
  ].filter((problem): problem is string => problem !== null)
}

/** 选出 date（YYYY-MM-DD）当天有效的规则表。 */
export function selectRuleTable(tables: readonly RuleTable[], date: string): RuleTable | null {
  return tables
    .filter((table) => table.effectiveFrom <= date)
    .reduce<RuleTable | null>(
      (latest, table) => (latest === null || table.effectiveFrom > latest.effectiveFrom ? table : latest),
      null,
    )
}
