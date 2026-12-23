import { describe, expect, it } from 'vitest'
import { beatAt, changePiece, LEAD_MS, retime, type Segment, segmentAt, start, stop, timeOfBeat } from '../shared/transport'

const idle: Segment[] = [{ t: 0, beat: 0, bpm: 0, piece: 'canon' }]

describe('transport', () => {
  it('moves at the tempo once the network delay has passed', () => {
    const s = start(idle, 1000, 120)
    expect(beatAt(s, 1000)).toBe(0)
    expect(beatAt(s, 1000 + LEAD_MS + 500)).toBeCloseTo(1)
    expect(timeOfBeat(segmentAt(s, 5000), 1)).toBeCloseTo(1000 + LEAD_MS + 500)
  })

  it('changes tempo without a jump, even in bursts', () => {
    let s = start(idle, 0, 100)
    for (let i = 0; i < 40; i++) {
      const now = 2000 + i * 60
      const before = beatAt(s, now + LEAD_MS)
      s = retime(s, now, 80 + i)
      expect(beatAt(s, now + LEAD_MS)).toBeCloseTo(before, 6)
      expect([...s].sort((a, b) => a.t - b.t)).toEqual(s)
    }
    for (let t = 4340; t < 8000; t += 10) expect(beatAt(s, t + 10)).toBeGreaterThan(beatAt(s, t))
    expect(s.length).toBeLessThan(12)
  })

  it('starts again from the top of the interrupted bar', () => {
    let s = start(idle, 0, 60)
    s = stop(s, 6000)
    const frozen = beatAt(s, 20000)
    expect(beatAt(s, 30000)).toBe(frozen)
    s = start(s, 30000, 60)
    expect(beatAt(s, 30000 + LEAD_MS)).toBe(Math.floor(frozen / 4) * 4)
  })

  it('changes piece on the bar line', () => {
    let s = start(idle, 0, 60)
    s = changePiece(s, 5000, 'gymnopedie')
    const change = s.at(-1) as Segment
    expect(change).toMatchObject({ beat: 0, piece: 'gymnopedie' })
    expect(beatAt(s, change.t - 1e-6) % 4).toBeCloseTo(4, 3)
  })
})
