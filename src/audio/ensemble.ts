import { INSTRUMENTS, type InstrumentId } from '../../shared/instruments'
import type { Musician, Stroke } from '../../shared/protocol'
import type { Session } from '../net/session'
import { sectionOf } from '../stage/seating'
import { Echo } from './echo'
import type { AudioEngine } from './engine'
import { type Chair, Performer } from './performer'
import type { Sampler } from './sampler'

/** The place of an instrument in the stereo field: where the conductor sees it. */
const panOf = (id: InstrumentId) => {
  const s = sectionOf({ cx: 0, cy: 0, r: 1, podium: 0, from: Math.PI, to: Math.PI * 2, portrait: false }, id)
  return Math.cos((s.a0 + s.a1) / 2) * 0.75
}

/**
 * The whole orchestra on one device: the stage screen, or that of a musician who plays from afar. It sounds
 * every part that nobody can be heard playing here: from the score, or from the gestures of whoever is far away.
 */
export class Ensemble {
  readonly performer: Performer
  private readonly chairs = new Map<InstrumentId, Chair>()
  private readonly echoes = new Map<string, { instrument: InstrumentId; echo: Echo }>()

  constructor(
    private readonly engine: AudioEngine,
    private readonly sampler: Sampler,
    private readonly session: () => Session,
    /** Does the sound of this musician reach this place without us? */
    private readonly isHeard: (m: Musician) => boolean,
  ) {
    this.performer = new Performer(
      engine,
      sampler,
      (local) => session().clock.toRoom(local),
      () => session()?.state ?? null,
    )
    for (const { id } of INSTRUMENTS) {
      this.chairs.set(id, this.performer.add(id, panOf(id)))
      sampler.load(id).catch(() => setTimeout(() => sampler.load(id).catch(() => {}), 3000))
    }
  }

  /** Shares the parts out again. To be called when a musician comes, goes, or takes over. */
  arrange(): void {
    const { musicians, status } = this.session()
    // Cut off from the room, no gesture arrives any more: the score takes the distant parts back.
    const present = musicians.filter((m) => m.ready && (status === 'open' || this.isHeard(m)))
    for (const [id, chair] of this.chairs) {
      const desk = present.filter((m) => m.instrument === id)
      const byHand = desk.length > 0 && desk.every((m) => m.live)
      // A device that is heard here holds its chair. If it falls asleep, this one takes the part back.
      if (desk.some(this.isHeard) || byHand) this.performer.pause(chair)
      else chair.playing = true
    }
    const distant = new Map(present.filter((m) => m.live && !this.isHeard(m)).map((m) => [m.id, m.instrument]))
    for (const [id, { instrument, echo }] of this.echoes) {
      if (distant.get(id) === instrument) continue
      echo.dispose()
      this.echoes.delete(id)
    }
    for (const [id, instrument] of distant) {
      if (this.echoes.has(id)) continue
      const { inst, channel } = this.chairs.get(instrument) as Chair
      const { engine, sampler } = this
      const now = () => this.session().now()
      this.echoes.set(id, {
        instrument,
        echo: new Echo({ inst, engine, sampler, channel, now, state: () => this.session().state }),
      })
    }
  }

  /** Someone has just played. Only those who cannot be heard from here are sounded. */
  receive(id: string, at: number, strokes: readonly Stroke[]): void {
    this.echoes.get(id)?.echo.receive(at, strokes)
  }

  /** Another room takes over, with its own clock and its own musicians. */
  reset(): void {
    this.performer.reset()
    for (const { echo } of this.echoes.values()) echo.dispose()
    this.echoes.clear()
  }

  tick(): void {
    this.performer.tick()
    for (const { echo } of this.echoes.values()) echo.tick()
  }
}
