import { describe, expect, it } from 'vitest'
import { RoomClock } from '../src/net/clock'

/** Reproducible generator (mulberry32). */
function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A phone on a given network; returns its clock error over time, in ms. */
function simulate(seed: number, net: { base: number; jitter: number; spike: number }, seconds = 60) {
  const rand = rng(seed)
  const drift = (rand() - 0.5) * 80e-6
  const origin = rand() * 1e6
  const local = (t: number) => (t - origin) * (1 + drift)
  const trip = () => net.base + -Math.log(1 - rand()) * net.jitter + (rand() < 0.08 ? rand() * net.spike : 0)
  const clock = new RoomClock()
  const errors: { t: number; error: number }[] = []
  let t = 5000
  let i = 0
  while (t < 5000 + seconds * 1000) {
    const arrive = t + trip()
    const back = arrive + trip()
    clock.add(local(t), Math.floor(arrive), local(back))
    t = Math.max(back, t) + (i++ < 12 ? 120 : 2500)
    errors.push({ t, error: clock.toRoom(local(t)) - t })
  }
  return { errors, clock }
}

const spread = (net: { base: number; jitter: number; spike: number }, after: number) => {
  const finals = Array.from({ length: 40 }, (_, i) =>
    simulate(i + 1, net)
      .errors.filter((e) => e.t > 5000 + after)
      .map((e) => e.error),
  )
  return finals.flat().sort((a, b) => a - b)
}

describe('room clock', () => {
  it('Wi-Fi: forty phones fit within a few milliseconds', () => {
    const e = spread({ base: 4, jitter: 3, spike: 80 }, 5000)
    const p = (q: number) => e[Math.floor(q * (e.length - 1))] as number
    expect(p(0.975) - p(0.025)).toBeLessThan(5)
  })

  it('4G: the gap stays below the point where the ear tells two attacks apart', () => {
    const e = spread({ base: 30, jitter: 12, spike: 200 }, 5000)
    const p = (q: number) => e[Math.floor(q * (e.length - 1))] as number
    expect(p(0.975) - p(0.025)).toBeLessThan(20)
  })

  it('is usable in less than two seconds', () => {
    const { errors } = simulate(7, { base: 4, jitter: 3, spike: 80 })
    const early = errors.filter((e) => e.t > 6500 && e.t < 8000)
    for (const e of early) expect(Math.abs(e.error)).toBeLessThan(6)
  })

  it('always moves forward, without an audible jump once settled', () => {
    const { clock } = simulate(3, { base: 20, jitter: 10, spike: 300 })
    let last = clock.toRoom(70_000)
    for (let t = 70_010; t < 75_000; t += 10) {
      const v = clock.toRoom(t)
      expect(v - last).toBeGreaterThan(9)
      expect(v - last).toBeLessThan(11)
      last = v
    }
  })
})
