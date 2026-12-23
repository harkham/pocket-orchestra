import type { Instrument } from '../../shared/instruments'
import { chordAt, pitchAt } from '../../shared/music/harmony'
import { piece } from '../../shared/music/pieces'
import type { RoomState } from '../../shared/protocol'
import { beatAt, segmentAt } from '../../shared/transport'
import type { AudioEngine, Channel } from '../audio/engine'
import type { Sampler, Voice } from '../audio/sampler'

/** Subdivision that strikes snap to. */
const GRID = 0.25

interface Finger {
  u: number
  v: number
  at: number
  /** Smoothed speed of the gesture, in screen widths per second. */
  speed: number
  pressedAt: number
  voice: Voice | null
  midi: number
  level: number
  /** Next repeat of a held strike, in beats. */
  next: number
  strokedAt: number
}

export interface HandDeps {
  inst: Instrument
  engine: AudioEngine
  sampler: Sampler
  channel: Channel
  now: () => number
  state: () => RoomState | null
  /** A sound has just left, to be heard in `delay` ms. */
  onStroke: (pos: number, vel: number, ms: number, delay: number) => void
}

/**
 * The hand on the instrument. Position and speed become notes, always taken from the chord of the moment:
 * there is no such thing as a wrong note, only choices.
 */
export class Hand {
  private readonly fingers = new Map<number | string, Finger>()

  constructor(private readonly deps: HandDeps) {}

  get busy(): boolean {
    return this.fingers.size > 0
  }

  down(id: number | string, u: number, v: number): void {
    const now = performance.now()
    const f: Finger = { u, v, at: now, speed: 0, pressedAt: now, voice: null, midi: 0, level: 0, next: 0, strokedAt: 0 }
    this.fingers.set(id, f)
    const { gesture } = this.deps.inst
    if (gesture === 'strum') this.pluck(u, 0.6, 0)
    else if (gesture === 'strike') this.firstStrike(f)
    else {
      f.level = this.targetLevel(f, now)
      this.sing(f, false)
    }
  }

  move(id: number | string, u: number, v: number): void {
    const f = this.fingers.get(id)
    if (!f) return
    const now = performance.now()
    const dt = Math.max(1, now - f.at) / 1000
    const speed = Math.hypot(u - f.u, v - f.v) / dt
    f.speed += (speed - f.speed) * Math.min(1, dt * 14)
    if (this.deps.inst.gesture === 'strum') this.strum(f.u, u, f.speed)
    f.u = u
    f.v = v
    f.at = now
  }

  up(id: number | string): void {
    const f = this.fingers.get(id)
    if (!f) return
    this.fingers.delete(id)
    f.voice?.release(undefined, this.deps.inst.gesture === 'swell' ? 0.7 : 0.22)
  }

  releaseAll(): void {
    for (const id of [...this.fingers.keys()]) this.up(id)
  }

  /** To be called about every 25 ms: held notes, chord changes, repeats. */
  tick(): void {
    const now = performance.now()
    for (const f of this.fingers.values()) {
      const idle = now - f.at
      if (idle > 40) f.speed *= Math.exp(-(idle - 40) / 900)
      if (this.deps.inst.gesture === 'strike') this.repeat(f)
      else if (this.deps.inst.gesture !== 'strum') {
        const target = this.targetLevel(f, now)
        f.level += (target - f.level) * 0.22
        f.voice?.setLevel(f.level)
        this.sing(f, true)
        if (now - f.strokedAt > 70) {
          f.strokedAt = now
          this.deps.onStroke(f.u, f.level, 130, 0)
        }
      }
    }
  }

  private targetLevel(f: Finger, now: number): number {
    switch (this.deps.inst.gesture) {
      case 'bow':
        return Math.min(1, 0.3 + f.speed * 0.42)
      case 'breath':
        return 0.3 + 0.7 * f.v
      default:
        return Math.min(1, 0.22 + ((now - f.pressedAt) / 1800) * 0.78)
    }
  }

  private pitch(u: number, at = this.deps.now()): number {
    const state = this.deps.state()
    if (!state) return pitchAt(this.deps.inst, { at: 0, pcs: [2, 6, 9] }, u)
    const p = piece(segmentAt(state.segments, at).piece)
    // Looking half a beat ahead would let the next chord be heard too early: we stay in the present.
    return pitchAt(this.deps.inst, chordAt(p.harmony, beatAt(state.segments, at) % p.length), u)
  }

  /** Keeps the held note in agreement with the finger and the harmony. */
  private sing(f: Finger, legato: boolean): void {
    const midi = this.pitch(f.u)
    if (f.voice && midi === f.midi) return
    const { sampler, channel, inst } = this.deps
    const next = sampler.hold(channel, inst.id, midi, f.level, legato)
    if (!next) return
    f.voice?.release(undefined, 0.1)
    f.voice = next
    f.midi = midi
  }

  private strum(from: number, to: number, speed: number): void {
    const { cells } = this.deps.inst
    const a = Math.floor(clamp(from) * cells)
    const b = Math.floor(clamp(to) * cells)
    if (a === b) return
    const step = Math.sign(b - a)
    const vel = Math.min(1, 0.4 + speed * 0.16)
    const count = Math.abs(b - a)
    // A quick gesture crosses several strings at once: we spread them out instead of striking a block.
    for (let i = 1; i <= count; i++) this.pluck((a + step * i + 0.5) / cells, vel, ((i - 1) * 14) / Math.max(1, count / 2))
  }

  private pluck(u: number, vel: number, delay: number): void {
    const { sampler, channel, inst, engine, onStroke } = this.deps
    sampler.note(channel, inst.id, this.pitch(u), vel, engine.ctx.currentTime + delay / 1000, 1)
    onStroke(u, vel, 0, delay)
  }

  private firstStrike(f: Finger): void {
    const { now, state, inst } = this.deps
    const segments = state()?.segments
    const t = now()
    const s = segments && segmentAt(segments, t)
    if (!s || s.bpm === 0) {
      f.next = Number.POSITIVE_INFINITY
      return this.hit(f, 0.75, 0)
    }
    const beatMs = 60000 / s.bpm
    const beat = beatAt(segments, t)
    const phase = (beat / GRID) % 1
    // The magnet: just after the grid we play right away, just before it we wait for it.
    const wait = phase < 0.5 ? 0 : (1 - phase) * GRID * beatMs
    this.hit(f, 0.8, wait)
    f.next = (Math.floor(beat / inst.every + 0.5) + 1) * inst.every
  }

  private repeat(f: Finger): void {
    const { now, state, inst } = this.deps
    const segments = state()?.segments
    const t = now()
    const s = segments && segmentAt(segments, t)
    if (!s || s.bpm === 0 || f.next === Number.POSITIVE_INFINITY) return
    const beat = beatAt(segments, t)
    const beatMs = 60000 / s.bpm
    // Next piece, or a step back in time: we line up with the new bar.
    if (Math.abs(f.next - beat) > inst.every * 3) f.next = Math.ceil(beat / inst.every) * inst.every
    const wait = (f.next - beat) * beatMs
    if (wait > 45) return
    const onBeat = Math.abs(f.next - Math.round(f.next)) < 0.01
    if (wait > -40) this.hit(f, onBeat ? 0.72 : 0.5, Math.max(0, wait))
    f.next += inst.every
  }

  private hit(f: Finger, vel: number, delay: number): void {
    const { sampler, channel, inst, engine, onStroke, now } = this.deps
    const midi = this.pitch(f.u, now() + delay)
    sampler.note(channel, inst.id, midi, vel, engine.ctx.currentTime + delay / 1000, inst.id === 'bass' ? 1.2 : 0.6)
    onStroke(f.u, vel, 0, delay)
  }
}

const clamp = (v: number) => Math.max(0, Math.min(0.9999, v))
