import { describe, expect, it } from 'vitest'
import { settlePool } from '../src/narad'

describe('settlePool', () => {
  it('never runs more than the limit at once and keeps results in input order', async () => {
    let running = 0
    let peak = 0
    const results = await settlePool([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, async (n) => {
      running++
      peak = Math.max(peak, running)
      await new Promise((r) => setTimeout(r, 10 - n))
      running--
      if (n === 4) throw new Error('four')
      return n * 2
    })
    expect(peak).toBe(3)
    expect(results.map((r) => (r.status === 'fulfilled' ? r.value : (r.reason as Error).message))).toEqual([2, 4, 6, 'four', 10, 12, 14, 16, 18, 20])
  })
  it('handles an empty list', async () => {
    expect(await settlePool([], 5, async () => 1)).toEqual([])
  })
})
