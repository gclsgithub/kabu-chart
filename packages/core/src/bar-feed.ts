import type { Bar, BarPage, ChartDataAdapter, ChartIssue, PeriodId, StreamStatus } from './types'
import { validateBars } from './validate'

export const PAGE_SIZE = 500

interface Session {
  readonly code: string
  readonly period: PeriodId
  readonly controller: AbortController
  oldest: number | null
  hasMore: boolean
  prefetched: Promise<BarPage> | null
}

/**
 * 按"品种 + 周期"管理加载。
 * 切换后，旧会话的请求会被取消，结果返回 null，不会混入新图表。
 */
export class BarFeed {
  #session: Session | null = null
  #unsubscribe: (() => void) | null = null

  constructor(
    private readonly adapter: ChartDataAdapter,
    private readonly onIssue: (issue: ChartIssue) => void,
  ) {}

  async open(code: string, period: PeriodId): Promise<BarPage | null> {
    this.close()
    const session: Session = {
      code, period, controller: new AbortController(), oldest: null, hasMore: false, prefetched: null,
    }
    this.#session = session
    return this.#settle(session, this.#fetch(session, null))
  }

  /** 失败后可以再次调用来重试。 */
  async loadOlder(): Promise<BarPage | null> {
    const session = this.#session
    if (!session) return null
    if (!session.hasMore || session.oldest === null) return { bars: [], hasMore: false }
    const pending = session.prefetched ?? this.#fetch(session, session.oldest)
    session.prefetched = null
    return this.#settle(session, pending)
  }

  subscribe(onBar: (bar: Bar) => void, onStatus: (status: StreamStatus) => void): void {
    const session = this.#session
    this.unsubscribe()
    if (!session || !this.adapter.subscribeBar) return
    const isCurrent = (): boolean => this.#session === session
    this.#unsubscribe = this.adapter.subscribeBar(
      { code: session.code, period: session.period },
      {
        onBar: (bar) => {
          if (!isCurrent()) return
          const { bars, problems } = validateBars([bar])
          this.#report(problems)
          const valid = bars[0]
          if (valid) onBar(valid)
        },
        onStatus: (status) => {
          if (isCurrent()) onStatus(status)
        },
      },
    )
  }

  unsubscribe(): void {
    this.#unsubscribe?.()
    this.#unsubscribe = null
  }

  close(): void {
    this.unsubscribe()
    this.#session?.controller.abort()
    this.#session = null
  }

  async #settle(session: Session, pending: Promise<BarPage>): Promise<BarPage | null> {
    try {
      const page = await pending
      if (this.#session !== session) return null
      session.oldest = page.bars[0]?.timestamp ?? session.oldest
      session.hasMore = page.hasMore
      this.#prefetch(session)
      return page
    } catch (error) {
      if (this.#session !== session) return null
      throw error
    }
  }

  /** 提前取下一页，拖到最左边时不用等待。失败不提示，用户真正需要时会重新请求。 */
  #prefetch(session: Session): void {
    if (!session.hasMore || session.oldest === null) return
    const pending = this.#fetch(session, session.oldest)
    session.prefetched = pending
    pending.catch(() => {
      if (session.prefetched === pending) session.prefetched = null
    })
  }

  async #fetch(session: Session, before: number | null): Promise<BarPage> {
    const page = await this.adapter.getBars({
      code: session.code, period: session.period, before, limit: PAGE_SIZE, signal: session.controller.signal,
    })
    const { bars, problems } = validateBars(page.bars, before)
    if (this.#session === session) this.#report(problems)
    // 空页还声称有更多数据会造成无限请求，这里直接停止
    return { bars, hasMore: page.hasMore === true && bars.length > 0 }
  }

  #report(problems: readonly string[]): void {
    if (problems.length > 0) this.onIssue({ code: 'invalid-bar', message: problems.join('；') })
  }
}
