export interface SessionLine {
  readonly x: number
  readonly boundary: 'lunch' | 'day'
}

/** 换日线的平均间距小于这些像素时不画，避免盖住 K 线 */
const MIN_DAY_WIDTH = { lunch: 64, day: 24 }

/** 按画面里的疏密，决定画哪些午休和换日的分隔线。 */
export function visibleSessionLines(lines: readonly SessionLine[]): readonly SessionLine[] {
  const days = lines.filter(({ boundary }) => boundary === 'day')
  if (days.length < 2) return lines
  const dayWidth = (days.at(-1)!.x - days[0]!.x) / (days.length - 1)
  if (dayWidth < MIN_DAY_WIDTH.day) return []
  return dayWidth < MIN_DAY_WIDTH.lunch ? days : lines
}
