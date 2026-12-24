import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { InstrumentId } from '../shared/instruments'
import type { Musician, RoomState, Stroke } from '../shared/protocol'
import type { AudioEngine } from '../src/audio/engine'
import { Ensemble } from '../src/audio/ensemble'
import type { Sampler } from '../src/audio/sampler'
import type { Session } from '../src/net/session'

const LATENCY = 30
const room = { now: 10_000 }
const session = { status: 'open', musicians: [] as Musician[], state: null as RoomState | null }
const voices: { midi: number; level: number; released: boolean }[] = []
const note = vi.fn()
let ensemble: Ensemble

const sampler = {
  load: async () => {},
  isReady: () => false,
  leadFor: () => 0,
  hush: vi.fn(),
  note,
  hold: (_: unknown, __: unknown, midi: number, level: number) => {
    const voice = { midi, level, released: false }
    voices.push(voice)
    return { setLevel: (v: number) => (voice.level = v), release: () => (voice.released = true) }
  },
}
const engine = {
  running: true,
  trim: 0,
  ctx: { currentTime: 0 },
  track() {},
  timeFor: (ms: number) => ms / 1000,
  channel: () => ({}),
}

const musician = (id: string, instrument: InstrumentId, more: Partial<Musician> = {}): Musician => ({
  id,
  name: id,
  instrument,
  ready: true,
  live: false,
  afar: false,
  watch: false,
  trim: 0,
  rtt: 0,
  err: 0,
  ...more,
})
/** Which parts of the score this device leaves to others. */
const silent = () => [...ensemble.performer.chairs].filter((c) => !c.playing).map((c) => c.inst.id)
const seat = (...list: Musician[]) => {
  session.musicians = list
  ensemble.arrange()
}
/** Room times at which the notes sound. */
const rung = () => note.mock.calls.map((c) => Math.round((c[4] as number) * 1000))

beforeEach(() => {
  room.now = 10_000
  vi.spyOn(performance, 'now').mockImplementation(() => room.now)
  Object.assign(session, {
    status: 'open',
    musicians: [],
    state: { segments: [{ t: 0, beat: 0, bpm: 60, piece: 'canon' }], bpm: 60, dynamics: 0.7 },
    now: () => room.now,
    clock: { toRoom: (t: number) => t },
  })
  voices.length = 0
  note.mockClear()
  const place = session as unknown as Session
  ensemble = new Ensemble(
    engine as unknown as AudioEngine,
    sampler as unknown as Sampler,
    () => place,
    (m) => !m.afar,
  )
})

describe('the stage', () => {
  it('leaves a part to a phone in the room, but keeps that of a distant musician', () => {
    seat(musician('near', 'harp'), musician('far', 'flute', { afar: true }))
    expect(silent()).toEqual(['harp'])
  })

  it('lets the score go when a distant musician takes over, and picks it up afterwards', () => {
    seat(musician('far', 'flute', { afar: true, live: true }))
    expect(silent()).toEqual(['flute'])
    seat(musician('far', 'flute', { afar: true }))
    expect(silent()).toEqual([])
  })

  it('takes the distant parts back when the network fails', () => {
    session.musicians = [musician('far', 'flute', { afar: true, live: true }), musician('near', 'harp')]
    session.status = 'lost'
    ensemble.arrange()
    expect(silent()).toEqual(['harp'])
  })

  it('never sounds a phone of the room a second time', () => {
    seat(musician('near', 'marimba', { live: true }))
    ensemble.receive('near', room.now, [[0.5, 0.8, 0, 0, 0]])
    expect(note).not.toHaveBeenCalled()
  })
})

describe('a distant hand', () => {
  it('strikes on the beat when the network leaves it time to, and at once when it does not', () => {
    seat(musician('far', 'marimba', { afar: true, live: true }))
    ensemble.receive('far', room.now + 15, [[0.5, 0.8, 0, 0, 0]])
    ensemble.receive('far', room.now - LATENCY, [[0.5, 0.8, 0, 0, 0]])
    expect(rung()).toEqual([10_015, 10_000])
  })

  it('sweeps the harp in the rhythm it was played in, whatever the network does', () => {
    seat(musician('far', 'harp', { afar: true, live: true }))
    const sweep: Stroke[] = [0, 14, 28, 42].map((after, i) => [0.2 + i * 0.1, 0.7, 0, after, 0])
    ensemble.receive('far', room.now - LATENCY, sweep)
    // The next packet arrives faster: it waits as long as the first.
    ensemble.receive('far', room.now + 60, [[0.7, 0.7, 0, 0, 0]])
    const times = rung()
    expect(times.slice(0, 4)).toEqual([10_000, 10_014, 10_028, 10_042])
    expect(times[4]).toBeGreaterThanOrEqual(10_089)
    expect(times[4]).toBeLessThanOrEqual(10_090)
  })

  it('holds a note, follows its dynamics, tells two fingers apart, and lets go', () => {
    seat(musician('far', 'violin', { afar: true, live: true }))
    ensemble.receive('far', room.now, [
      [0.2, 0.4, 130, 0, 0],
      [0.9, 0.4, 130, 0, 1],
    ])
    ensemble.tick()
    expect(voices).toHaveLength(2)
    ensemble.receive('far', room.now, [
      [0.2, 0.9, 130, 0, 0],
      [0.9, 0, 0, 0, 1],
    ])
    ensemble.tick()
    expect(voices).toMatchObject([
      { level: 0.9, released: false },
      { level: 0.4, released: true },
    ])
  })

  it('does not hold forever the note of someone who has vanished', () => {
    seat(musician('far', 'violin', { afar: true, live: true }))
    ensemble.receive('far', room.now, [[0.2, 0.4, 130, 0, 0]])
    ensemble.tick()
    room.now += 600
    ensemble.tick()
    expect(voices).toMatchObject([{ released: true }])
  })

  it('falls silent when its musician changes instruments or leaves', () => {
    seat(musician('far', 'violin', { afar: true, live: true }))
    ensemble.receive('far', room.now, [[0.2, 0.4, 130, 0, 0]])
    ensemble.tick()
    seat(musician('far', 'horn', { afar: true }))
    expect(voices).toMatchObject([{ released: true }])
  })

  it('forgets gestures that arrive long after the fact', () => {
    seat(musician('far', 'marimba', { afar: true, live: true }))
    ensemble.receive('far', room.now - 5000, [[0.5, 0.8, 0, 0, 0]])
    ensemble.receive('far', room.now + 60_000, [[0.5, 0.8, 0, 0, 0]])
    expect(note).not.toHaveBeenCalled()
  })
})
