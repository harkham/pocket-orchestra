import type { Instrument } from '../../shared/instruments'
import { chordAt, pitchAt } from '../../shared/music/harmony'
import { piece } from '../../shared/music/pieces'
import type { RoomState, Stroke } from '../../shared/protocol'
import { beatAt, segmentAt } from '../../shared/transport'
import type { AudioEngine, Channel } from './engine'
import type { Sampler, Voice } from './sampler'

/** The note under a finger at position `u`, in the chord of the instant `at`. */
export function pitchUnder(inst: Instrument, state: RoomState | null, at: number, u: number): number {
  if (!state) return pitchAt(inst, { at: 0, pcs: [2, 6, 9] }, u)
  const p = piece(segmentAt(state.segments, at).piece)
  return pitchAt(inst, chordAt(p.harmony, beatAt(state.segments, at) % p.length), u)
}

/** How long a plucked or struck note is held, in s. */
export const holdOf = (inst: Instrument) => (inst.gesture === 'strum' ? 1 : inst.id === 'bass' ? 1.2 : 0.6)
/** How long a held note takes to die once the finger is up, in s. */
export const fadeOf = (inst: Instrument) => (inst.gesture === 'swell' ? 0.7 : 0.22)

/** Beyond this delay, better a jolt than a hand that lags further and further behind the orchestra. */
const MAX_DELAY_MS = 400
/** A gesture held up longer than this on the network is no longer music. */
const STALE_MS = 1500
/** A held note repeats itself every 70 ms. Past this silence, its musician has lost the network. */
const SILENCE_MS = 500

interface Held {
  voice: Voice | null
  midi: number
  heardAt: number
}

export interface EchoDeps {
  inst: Instrument
  engine: AudioEngine
  sampler: Sampler
  channel: Channel
  /** Room time. */
  now: () => number
  state: () => RoomState | null
}

/**
 * The hand of a musician who plays far from here, sounded on this device. The network carries gestures, never
 * sound: each one is turned into a note on arrival, in the chord heard here at that instant.
 */
export class Echo {
  /** How long gestures are held back so that they all keep the rhythm they were played in. */
  private delay = 0
  private queue: { due: number; stroke: Stroke }[] = []
  private readonly held = new Map<number, Held>()

  constructor(private readonly deps: EchoDeps) {}

  /** `at` is the room time of the gesture that opens `strokes`. */
  receive(at: number, strokes: readonly Stroke[]): void {
    const { inst, engine, now: roomNow } = this.deps
    const now = roomNow()
    const toLocal = performance.now() - now
    const needed = Math.max(0, now - at)
    // A late packet is made up for at once; calm returns little by little.
    this.delay += (needed - this.delay) * (needed > this.delay ? 1 : 0.02)
    const delay = Math.min(MAX_DELAY_MS, this.delay)
    for (const stroke of strokes) {
      const played = at + stroke[3]
      if (Math.abs(played - now) > STALE_MS) continue
      if (inst.gesture === 'strike') {
        // Strikes snap to the beat: the ones announced in time sound on it, like everyone else's.
        this.ring(stroke, Math.max(played, now), engine, toLocal)
      } else if (inst.gesture === 'strum') this.ring(stroke, Math.max(played + delay, now), engine, toLocal)
      else this.queue.push({ due: played + delay, stroke })
    }
  }

  /** To be called about every 25 ms. */
  tick(): void {
    const { inst, sampler, channel, state } = this.deps
    const now = this.deps.now()
    while (this.queue[0] && this.queue[0].due <= now) {
      const [u, level, , , finger] = (this.queue.shift() as (typeof this.queue)[number]).stroke
      if (level === 0) {
        this.lift(finger)
        continue
      }
      const midi = pitchUnder(inst, state(), now, u)
      const before = this.held.get(finger)
      if (before && before.midi === midi) {
        before.voice?.setLevel(level)
        before.heardAt = now
        continue
      }
      const voice = sampler.hold(channel, inst.id, midi, level, before !== undefined)
      before?.voice?.release(undefined, 0.1)
      this.held.set(finger, { voice, midi, heardAt: now })
    }
    for (const [finger, { heardAt }] of this.held) if (now - heardAt > SILENCE_MS) this.lift(finger)
  }

  dispose(): void {
    this.queue = []
    for (const finger of [...this.held.keys()]) this.lift(finger)
  }

  private lift(finger: number): void {
    this.held.get(finger)?.voice?.release(undefined, fadeOf(this.deps.inst))
    this.held.delete(finger)
  }

  private ring([u, vel]: Stroke, at: number, engine: AudioEngine, toLocal: number): void {
    const { inst, sampler, channel, state } = this.deps
    const midi = pitchUnder(inst, state(), at, u)
    const seconds = holdOf(inst)
    const when = engine.timeFor(at + toLocal) - sampler.leadFor(inst.id, midi, seconds)
    sampler.note(channel, inst.id, midi, vel, Math.max(engine.ctx.currentTime, when), seconds)
  }
}
