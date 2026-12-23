import { describe, expect, it } from 'vitest'
import { chirp, measureDelays, trimsFrom } from '../src/audio/chirp'

const RATE = 48000

/** A synthetic room: background noise, echoes, and each phone with its delay and its distance. */
function roomRecording(phones: { at: number; delay: number; gain: number; flip?: boolean }[], noise: number, seconds: number) {
  const out = new Float32Array(RATE * seconds)
  let seed = 42
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 31 - 1
  }
  for (let i = 0; i < out.length; i++) out[i] = rand() * noise
  const template = chirp(RATE)
  for (const p of phones) {
    const echoes = [
      [0, 1],
      [0.007, 0.7],
      [0.019, 0.5],
      [0.043, 0.35],
    ] as const
    for (const [d, g] of echoes) {
      const start = Math.round((p.at + p.delay / 1000 + d) * RATE)
      for (let i = 0; i < template.length; i++) {
        if (start + i < out.length)
          out[start + i] = (out[start + i] as number) + (template[i] as number) * p.gain * g * (p.flip ? -1 : 1)
      }
    }
  }
  return out
}

describe('tuning by microphone', () => {
  it('finds the delay of each phone despite noise and echoes', () => {
    const phones = [
      { at: 0.5, delay: 31.4, gain: 0.3 },
      { at: 1.2, delay: 214.7, gain: 0.05 },
      { at: 1.9, delay: 12.2, gain: 0.12, flip: true },
      { at: 2.6, delay: 88.8, gain: 0.02 },
    ]
    const rec = roomRecording(phones, 0.02, 4)
    const got = measureDelays(
      rec,
      RATE,
      phones.map((p) => p.at),
    )
    phones.forEach((p, i) => {
      expect(got[i], `phone ${i}`).not.toBeNull()
      expect(Math.abs((got[i] as number) - p.delay)).toBeLessThan(0.3)
    })
  })

  it('says so when it heard nothing', () => {
    expect(measureDelays(roomRecording([], 0.05, 2), RATE, [0.5])).toEqual([null])
  })

  it('lines everyone up with the promptest', () => {
    expect(
      trimsFrom(
        new Map([
          ['a', 30],
          ['b', 210.04],
          ['host', 25],
        ]),
      ),
    ).toEqual({ a: 5, b: 185, host: 0 })
  })
})
