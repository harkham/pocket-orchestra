import { beforeEach, describe, expect, it } from 'vitest'
import { INSTRUMENTS } from '../shared/instruments'
import { NAMES } from '../shared/names'
import { MAX_WATCHERS, type Musician, PROTOCOL, parseClientMessage, type ServerMessage } from '../shared/protocol'
import { Room, type Snapshot, type Wire } from '../shared/room'

class Phone implements Wire {
  inbox: ServerMessage[] = []
  closed = false
  constructor(private readonly room: Room) {
    room.connect(this)
  }
  send(m: ServerMessage) {
    this.inbox.push(structuredClone(m))
  }
  close() {
    this.closed = true
  }
  say(m: object) {
    this.room.receive(this, JSON.stringify(m))
    return this
  }
  last<T extends ServerMessage['t']>(t: T) {
    return this.inbox.findLast((m) => m.t === t) as Extract<ServerMessage, { t: T }>
  }
  get me() {
    return (this.last('me') ?? this.last('welcome')).me as Musician
  }
}

let now = 0
let saved: Snapshot | undefined
let room: Room
const host = (key = 'k1') => new Phone(room).say({ t: 'hello', v: PROTOCOL, role: 'host', id: 'h', key })
const player = (id: string, more = {}) => new Phone(room).say({ t: 'hello', v: PROTOCOL, role: 'player', id, ...more })

beforeEach(() => {
  now = 1000
  saved = undefined
  room = new Room(
    () => now,
    () => 0.3,
    (s) => {
      saved = structuredClone(s)
    },
  )
})

describe('room', () => {
  it('gives nine different instruments to the first nine', () => {
    const h = host()
    const phones = INSTRUMENTS.map((_, i) => player(`p${i}`))
    expect(new Set(phones.map((p) => p.me.instrument)).size).toBe(9)
    expect(new Set(phones.map((p) => p.me.name)).size).toBe(9)
    expect(h.last('musicians').musicians).toHaveLength(9)
  })

  it('refuses a second podium, an empty room, another version', () => {
    expect(player('a').last('refused').why).toBe('empty')
    host('k1')
    const intruder = host('k2')
    expect(intruder.last('refused').why).toBe('taken')
    expect(intruder.closed).toBe(true)
    expect(host('k1').last('welcome')).toBeTruthy()
    const old = new Phone(room).say({ t: 'hello', v: 0, role: 'player', id: 'x' })
    expect(old.last('refused').why).toBe('version')
  })

  it('does not let a phone conduct', () => {
    const h = host()
    player('a').say({ t: 'start' }).say({ t: 'dynamics', v: 0 })
    expect(h.last('state')).toBeUndefined()
  })

  it('gives its seat back to a phone that returns, without counting it twice', () => {
    const h = host()
    const a = player('a')
    const { instrument, name } = a.me
    const back = player('a', { want: instrument, name, trim: 42 })
    expect(a.closed).toBe(true)
    expect(back.me).toMatchObject({ instrument, name, trim: 42 })
    expect(h.last('musicians').musicians).toHaveLength(1)
  })

  it('dates changes in the future, the same for everyone', () => {
    const h = host()
    const a = player('a')
    h.say({ t: 'start' })
    expect(a.last('state')).toEqual(h.last('state'))
    expect(a.last('state').state.segments.at(-1)?.t).toBeGreaterThan(now)
  })

  it('finds its state again after hibernation', () => {
    host().say({ t: 'start' }).say({ t: 'tempo', bpm: 111 })
    const awake = new Room(
      () => now,
      () => 0,
      () => {},
      saved,
    )
    const h = new Phone(awake)
    awake.connect(h, { role: 'host' })
    h.say({ t: 'dynamics', v: 0.2 })
    expect(h.last('state').state).toMatchObject({ dynamics: 0.2, bpm: 111 })
  })

  it('tunes: stops the music, lines up the phones that are ready, hands out the corrections', () => {
    const h = host()
    h.say({ t: 'start' })
    now += 2000
    const a = player('a', { ready: true })
    player('b')
    h.say({ t: 'tune' })
    expect(h.last('state').state.segments.at(-1)?.bpm).toBe(0)
    expect(a.last('tune').order).toEqual(['host', 'a'])
    h.say({ t: 'trims', ms: { host: 0, a: 180.5 } })
    expect(a.me.trim).toBe(180.5)
  })

  it('tunes even a phone with a trick name, without depriving the next ones of their correction', () => {
    const h = host()
    const trap = player('constructor', { ready: true })
    const a = player('a', { ready: true })
    h.say({ t: 'trims', ms: { a: 12 } })
    expect(trap.me.trim).toBe(0)
    expect(a.me.trim).toBe(12)
  })

  it('passes gestures on to the podium and to those who watch, and cuts off a device that talks too much', () => {
    const h = host()
    const a = player('a')
    const b = player('b')
    const c = player('c', { watch: true })
    const strokes = { t: 'strokes', at: now, s: [[0.5, 0.8, 200, 0, 0]] }
    a.say(strokes)
    expect(h.last('strokes')).toEqual({ ...strokes, id: 'a' })
    expect(c.last('strokes')).toEqual({ ...strokes, id: 'a' })
    expect(b.last('strokes')).toBeUndefined()
    for (let i = 0; i < 500; i++) a.say(strokes)
    expect(h.inbox.filter((m) => m.t === 'strokes').length).toBeLessThan(61)
  })
})

describe('from afar', () => {
  it('keeps a distant musician informed of who plays, and nobody else', () => {
    host()
    const far = player('far', { ready: true }).say({ t: 'place', afar: true, watch: true })
    const near = player('near')
    near.say({ t: 'live', on: true })
    expect(far.last('musicians').musicians).toMatchObject([
      { id: 'far', afar: true },
      { id: 'near', afar: false, live: true },
    ])
    expect(near.last('musicians')).toBeUndefined()
  })

  it('remembers where a musician plays from when they reconnect', () => {
    host()
    player('far')
    expect(player('far', { afar: true, watch: true }).me).toMatchObject({ afar: true, watch: true })
  })

  it('does not tune those whom the microphone cannot hear', () => {
    const h = host()
    player('far', { ready: true, afar: true })
    player('near', { ready: true })
    h.say({ t: 'tune' })
    expect(h.last('tune').order).toEqual(['host', 'near'])
  })

  it('limits how many devices are sent every gesture, but not how many play from afar', () => {
    host()
    const crowd = Array.from({ length: MAX_WATCHERS + 1 }, (_, i) => player(`p${i}`, { afar: true, watch: true }))
    const last = crowd.at(-1) as Phone
    expect(last.me).toMatchObject({ afar: true, watch: false })
    // Asking again takes nobody's turn, and a seat that frees up can be had.
    crowd[0]?.say({ t: 'place', afar: true, watch: true })
    expect(crowd[0]?.me.watch).toBe(true)
    room.disconnect(crowd[0] as Phone)
    last.say({ t: 'place', afar: true, watch: true })
    expect(last.me.watch).toBe(true)
  })
})

describe('presence', () => {
  it('lets a sleeping phone keep its seat, but no longer hold its instrument', () => {
    const h = host()
    const a = player('a', { ready: true }).say({ t: 'live', on: true })
    a.say({ t: 'ready', on: false })
    expect(h.last('musicians').musicians).toMatchObject([{ id: 'a', ready: false, live: false }])
    a.say({ t: 'ready', on: true })
    expect(h.last('musicians').musicians).toMatchObject([{ id: 'a', ready: true }])
  })

  it('frees the seat of a phone gone silent, not that of a quiet one', () => {
    const h = host()
    const gone = player('gone')
    const quiet = player('quiet')
    for (let i = 0; i < 4; i++) {
      now += 9000
      quiet.say({ t: 'ping', c: 0 })
    }
    expect(gone.closed).toBe(true)
    expect(quiet.closed).toBe(false)
    expect(h.last('musicians').musicians.map((m) => m.id)).toEqual(['quiet'])
  })

  it('shows out a connection that never introduces itself, but never the stage', () => {
    const h = host()
    const stranger = new Phone(room)
    const quiet = player('quiet')
    for (let i = 0; i < 4; i++) {
      now += 9000
      quiet.say({ t: 'ping', c: 0 })
    }
    expect(stranger.closed).toBe(true)
    expect(h.closed).toBe(false)
  })

  it('tells the phones whether the stage screen is there', () => {
    const h = host()
    const a = player('a')
    expect(a.last('welcome').hosted).toBe(true)
    room.disconnect(h)
    expect(a.last('host').present).toBe(false)
    expect(player('b').last('welcome').hosted).toBe(false)
    host()
    expect(a.last('host').present).toBe(true)
  })

  it('only puts house nicknames on the screen', () => {
    host()
    expect(player('a', { name: 'Allegro 2' }).me.name).toBe('Allegro 2')
    expect(NAMES).toContain(player('b', { name: 'A rude word' }).me.name)
  })
})

describe('protocol', () => {
  it.each([
    ['noise', 'not json'],
    ['a null', 'null'],
    ['an unknown type', '{"t":"rm -rf"}'],
    ['an absurd tempo', '{"t":"tempo","bpm":9000}'],
    ['dynamics that are not a number', '{"t":"dynamics","v":null}'],
    ['a gesture out of bounds', '{"t":"strokes","at":1,"s":[[2,0,0,0,0]]}'],
    ['a gesture without a date', '{"t":"strokes","s":[[0.5,0.5,0,0,0]]}'],
    ['a place that is neither here nor there', '{"t":"place","afar":"maybe","watch":true}'],
    ['a made-up instrument', '{"t":"swap","instrument":"kazoo"}'],
    ['a giant message', JSON.stringify({ t: 'ping', c: 1, pad: 'x'.repeat(5000) })],
  ])('rejects %s', (_, raw) => {
    expect(parseClientMessage(raw)).toBeNull()
  })
})
