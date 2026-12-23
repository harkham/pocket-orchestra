import { describe, expect, it } from 'vitest'
import { heardOffset } from '../src/audio/engine'

/** Real readings, on the same machine: the sound heard always lags behind the sound computed. */
describe('speaker delay', () => {
  it('takes Chrome at its word, as it dates the sound coming out', () => {
    const ctx = { currentTime: 5, outputLatency: 0.032, baseLatency: 0.005 }
    expect(heardOffset(ctx, { contextTime: 4.962, performanceTime: 5998 }, 6000)).toBeCloseTo(4962 - 5998, 6)
  })

  it('adds the delay that Safari reports, as it dates the sound being computed', () => {
    const ctx = { currentTime: 4.7467, outputLatency: 0.0207, baseLatency: 0.0027 }
    expect(heardOffset(ctx, { contextTime: 4.7467, performanceTime: 5916 }, 5916)).toBeCloseTo(4746.7 - 20.7 - 5916, 6)
  })

  it('does without a timestamp that is missing, null or absurd', () => {
    const ctx = { currentTime: 5, outputLatency: 0, baseLatency: 0.01 }
    const rough = 5000 - 10 - 6000
    for (const stamp of [undefined, { contextTime: 0, performanceTime: 0 }, { contextTime: 4.9, performanceTime: 90 }])
      expect(heardOffset(ctx, stamp, 6000)).toBe(rough)
  })
})
