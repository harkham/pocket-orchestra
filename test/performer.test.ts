import { expect, it, vi } from 'vitest'
import type { RoomState } from '../shared/protocol'
import type { AudioEngine } from '../src/audio/engine'
import { Performer } from '../src/audio/performer'
import type { Sampler } from '../src/audio/sampler'

/** A performer at the harp, in a room where the canon starts at time 0, with ears on every note scheduled. */
function harpist() {
  const note = vi.fn()
  const hush = vi.fn()
  const sampler = { isReady: () => true, leadFor: () => 0, note, hush } as unknown as Sampler
  const engine = {
    running: true,
    trim: 0,
    ctx: { currentTime: 0 },
    track() {},
    timeFor: (ms: number) => ms / 1000,
    channel: () => ({}),
  }
  const room = { now: 0 }
  const state: RoomState = { segments: [{ t: 0, beat: 0, bpm: 60, piece: 'canon' }], bpm: 60, dynamics: 0.7 }
  const performer = new Performer(
    engine as unknown as AudioEngine,
    sampler,
    () => room.now,
    () => state,
  )
  performer.add('harp')
  const play = (from: number, to: number) => {
    for (room.now = from; room.now < to; room.now += 25) performer.tick()
    return note.mock.calls.length
  }
  return { performer, play, hush }
}

it('schedules every note once, however often it looks at the score', () => {
  const { play } = harpist()
  const heard = play(0, 4000)
  expect(heard).toBeGreaterThan(4)
  expect(play(3900, 4000)).toBe(heard)
})

it('plays the opening notes again when another room takes over at nearly the same time', () => {
  const { performer, play, hush } = harpist()
  const heard = play(0, 1000)
  performer.reset()
  expect(hush).toHaveBeenCalled()
  expect(play(0, 1000)).toBe(heard * 2)
})
