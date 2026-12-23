import { describe, expect, it } from 'vitest'
import { INSTRUMENTS } from '../shared/instruments'
import { hallFor, instrumentAt, type Place, reseat, sectionOf, split } from '../src/stage/seating'

const SCREENS = [
  [1600, 900],
  [1024, 768],
  [844, 390],
  [667, 331],
  [390, 844],
  // The same phone and a smaller one, with the bars of the browser.
  [390, 664],
  [375, 553],
] as const

const hallOf = ([w, h]: readonly [number, number]) =>
  hallFor(w, h, w > h ? { portrait: false, top: 26, bottom: 84 } : { portrait: true, top: 108, bottom: 214 })
const middle = (p: Place) => ({ a: (p.a0 + p.a1) / 2, r: (p.r0 + p.r1) / 2 })

describe('the hall', () => {
  it('finds every instrument under the finger, on every screen', () => {
    for (const screen of SCREENS) {
      const hall = hallOf(screen)
      for (const { id } of INSTRUMENTS) {
        const { a, r } = middle(sectionOf(hall, id))
        expect(instrumentAt(hall, hall.cx + Math.cos(a) * r, hall.cy + Math.sin(a) * r)).toBe(id)
      }
    }
  })

  it('shares a section without any two places touching', () => {
    for (const { id } of INSTRUMENTS) {
      const section = sectionOf(hallOf(SCREENS[0]), id)
      for (let n = 1; n <= 14; n++) {
        const places = split(section, n)
        expect(places).toHaveLength(n)
        for (const [i, p] of places.entries()) {
          for (const q of places.slice(i + 1)) {
            expect(p.a1 <= q.a0 || q.a1 <= p.a0 || p.r1 <= q.r0 || q.r1 <= p.r0).toBe(true)
          }
        }
      }
    }
  })
})

describe('making room', () => {
  const section = sectionOf(hallOf(SCREENS[0]), 'violin')
  const travel = (from: Place[], to: Place[], seats: number[]) =>
    from.reduce((sum, old, i) => {
      const [p, q] = [middle(old), middle(to[seats[i] as number] as Place)]
      return sum + Math.hypot(p.r * Math.cos(p.a) - q.r * Math.cos(q.a), p.r * Math.sin(p.a) - q.r * Math.sin(q.a))
    }, 0)

  it('gives everyone one place, and only one, as musicians arrive one by one', () => {
    let places: Place[] = []
    for (let n = 1; n <= 40; n++) {
      const next = split(section, n)
      const seats = reseat([...places, null], next)
      expect([...seats].sort((a, b) => a - b)).toEqual([...next.keys()])
      places = seats.map((s) => next[s] as Place)
    }
  })

  it('moves nobody when nothing changes', () => {
    const places = split(section, 7)
    expect(reseat(places, places)).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('moves people less than going by number, on the way to two rows', () => {
    const before = split(section, 3)
    const after = split(section, 4)
    expect(new Set(before.map((p) => p.r0)).size).toBe(1)
    expect(new Set(after.map((p) => p.r0)).size).toBe(2)
    expect(travel(before, after, reseat([...before, null], after))).toBeLessThan(travel(before, after, [0, 1, 2]) * 0.8)
  })

  it('closes ranks when someone leaves', () => {
    const [, ...rest] = split(section, 3)
    expect(reseat(rest, split(section, 2))).toEqual([0, 1])
  })

  it('comes back to a single row without anyone crossing paths', () => {
    const rest = split(section, 4).slice(0, 3)
    const after = split(section, 3)
    const seats = reseat(rest, after)
    expect([...seats].sort()).toEqual([0, 1, 2])
    expect(travel(rest, after, seats)).toBeLessThan(travel(rest, after, [0, 1, 2]))
  })
})
