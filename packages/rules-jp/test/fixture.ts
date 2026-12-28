import type { RuleTable } from '../src'

/** 虚构数值，只用来测试算法，不是东证规则。 */
export const FICTIONAL_TABLE: RuleTable = {
  effectiveFrom: '2000-01-01',
  source: { url: 'https://example.com/fictional', checkedOn: '2000-01-01' },
  ticks: {
    standard: [{ upTo: 100, tick: 2 }, { upTo: 500, tick: 7 }, { upTo: null, tick: 50 }],
    topix500: [{ upTo: 100, tick: 0.1 }, { upTo: null, tick: 0.5 }],
  },
  limits: [{ below: 100, limit: 11 }, { below: 500, limit: 44 }, { below: null, limit: 99 }],
}
