import { type Instrument, type InstrumentId, instrument } from '../../shared/instruments'
import type { Note } from '../../shared/music/notation'
import { piece } from '../../shared/music/pieces'
import type { RoomState } from '../../shared/protocol'
import { beatAt, endOf, timeOfBeat } from '../../shared/transport'
import type { AudioEngine, Channel } from './engine'
import type { Sampler } from './sampler'

/** Scheduling margin: enough to absorb a hiccup, little enough to follow the conductor. */
const MARGIN_MS = 120
/** Longest attack in the sound bank. */
const MAX_LEAD_MS = 260

export interface Chair {
  readonly inst: Instrument
  readonly channel: Channel
  /** Is this device playing the score of this chair? */
  playing: boolean
}

export interface Played {
  chair: Chair
  note: Note
  /** Room time at which the note must be heard. */
  at: number
  /** Audio clock time at which it is scheduled, with the attack taken off. */
  when: number
}

/** First note positioned at `beat` or later. */
export function firstAt(notes: readonly Note[], beat: number): number {
  let lo = 0
  let hi = notes.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((notes[mid] as Note).at < beat) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** Plays the score: schedules each note a little ahead, to the exact sample. */
export class Performer {
  readonly chairs = new Set<Chair>()
  onNote: ((played: Played) => void) | null = null
  private readonly done = new Map<string, number>()
  private hushedAt = 0

  constructor(
    private readonly engine: AudioEngine,
    private readonly sampler: Sampler,
    private readonly toRoom: (local: number) => number,
    private readonly state: () => RoomState | null,
  ) {}

  add(id: InstrumentId, pan = 0): Chair {
    const inst = instrument(id)
    const chair: Chair = { inst, channel: this.engine.channel(inst, pan), playing: true }
    this.chairs.add(chair)
    return chair
  }

  remove(chair: Chair): void {
    this.pause(chair)
    this.chairs.delete(chair)
    setTimeout(() => chair.channel.dispose(), 4000)
  }

  pause(chair: Chair): void {
    if (!chair.playing) return
    chair.playing = false
    this.sampler.hush(chair.channel, this.engine.ctx.currentTime)
  }

  /** Another room takes over, with its own clock: nothing that was scheduled holds any longer. */
  reset(): void {
    for (const { channel } of this.chairs) this.sampler.hush(channel, this.engine.ctx.currentTime)
    this.done.clear()
    this.hushedAt = 0
  }

  tick(): void {
    this.engine.track()
    const state = this.state()
    if (!state || !this.engine.running) return
    const local = performance.now()
    const now = this.toRoom(local)
    const toLocal = local - now
    const { segments } = state
    const horizon = now + MARGIN_MS + MAX_LEAD_MS + this.engine.trim

    segments.forEach((s, i) => {
      const end = endOf(segments, s)
      if (end < now - 50 || s.t > horizon) return
      const previous = segments[i - 1]
      // Stop or change of piece: whatever is still ringing must die out at that instant.
      if (previous && s.t > this.hushedAt && (s.bpm === 0 || s.piece !== previous.piece)) {
        this.hushedAt = s.t
        for (const c of this.chairs) this.sampler.hush(c.channel, this.engine.timeFor(s.t + toLocal))
      }
      if (s.bpm === 0) return

      const { length, parts } = piece(s.piece)
      const from = beatAt([s], Math.max(s.t, now - 20))
      const to = beatAt([s], Math.min(end, horizon))
      for (const chair of this.chairs) {
        if (!chair.playing || !this.sampler.isReady(chair.inst.id)) continue
        const notes = parts[chair.inst.id]
        for (let loop = Math.floor(from / length); loop * length < to; loop++) {
          const base = loop * length
          for (let k = firstAt(notes, from - base); k < notes.length; k++) {
            const note = notes[k] as Note
            if (base + note.at >= to) break
            this.schedule(
              chair,
              note,
              `${chair.inst.id}${s.piece}${loop}:${k}`,
              timeOfBeat(s, base + note.at),
              s.bpm,
              now,
              toLocal,
            )
          }
        }
      }
    })
    if (this.done.size > 600) for (const [key, at] of this.done) if (at < now - 2000) this.done.delete(key)
  }

  private schedule(chair: Chair, note: Note, key: string, at: number, bpm: number, now: number, toLocal: number): void {
    const seconds = (note.dur * 60) / bpm
    const lead = this.sampler.leadFor(chair.inst.id, note.midi, seconds)
    if (at - lead * 1000 - this.engine.trim - MARGIN_MS > now) return
    // Already scheduled, perhaps at a slightly different tempo.
    const before = this.done.get(key)
    if (before !== undefined && Math.abs(before - at) < 300) return
    this.done.set(key, at)
    const when = this.engine.timeFor(at + toLocal) - lead
    this.sampler.note(chair.channel, chair.inst.id, note.midi, note.vel, when, seconds)
    this.onNote?.({ chair, note, at, when: when + lead })
  }
}

/** A metronome that keeps beating when the tab goes to the background. */
export function heartbeat(fn: () => void, ms = 25): () => void {
  const source = `setInterval(() => postMessage(0), ${ms})`
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  const worker = new Worker(url)
  worker.onmessage = fn
  return () => {
    worker.terminate()
    URL.revokeObjectURL(url)
  }
}
