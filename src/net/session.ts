import type { InstrumentId } from '../../shared/instruments'
import {
  type ClientMessage,
  type Musician,
  PROTOCOL,
  type Refusal,
  type Role,
  type RoomState,
  type ServerMessage,
} from '../../shared/protocol'
import type { Room, Wire } from '../../shared/room'
import { SITE } from '../site'
import { RoomClock } from './clock'

/** A channel to the room, whether it lies across the network or in the tab. */
export interface Link {
  send(raw: string): void
  close(): void
}

export interface LinkEvents {
  open(): void
  message(m: ServerMessage): void
  close(): void
}

export type Connect = (events: LinkEvents) => Link

export function overWebSocket(code: string): Connect {
  return (events) => {
    const url = new URL(`ws/${code}`, SITE)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(url)
    ws.onopen = () => events.open()
    ws.onmessage = (e) => events.message(JSON.parse(e.data))
    ws.onclose = () => events.close()
    return {
      send: (raw) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(raw)
      },
      close: () => ws.close(),
    }
  }
}

export function inTab(room: Room): Connect {
  return (events) => {
    let open = true
    const wire: Wire = {
      send: (m) => queueMicrotask(() => open && events.message(structuredClone(m))),
      close: () => {
        open = false
        queueMicrotask(() => events.close())
      },
    }
    room.connect(wire)
    queueMicrotask(() => events.open())
    return {
      send: (raw) => room.receive(wire, raw),
      close: () => {
        open = false
        room.disconnect(wire)
      },
    }
  }
}

export interface Identity {
  role: Role
  id: string
  key?: string
  want?: InstrumentId
  name?: string
  trim?: number
  ready?: boolean
  afar?: boolean
  watch?: boolean
}

export type Status = 'connecting' | 'open' | 'lost' | 'refused'

interface Events {
  welcome: []
  status: [Status]
  refused: [Refusal]
  state: [RoomState]
  me: [Musician]
  musicians: [Musician[]]
  strokes: [Extract<ServerMessage, { t: 'strokes' }>]
  tune: [Extract<ServerMessage, { t: 'tune' }>]
  host: [boolean]
}

/** Measurements in quick succession at first, to settle within a second. */
const BURST = 14
/** After a few spaced measurements, one every 9 s is enough to follow the drift. */
const STEADY = BURST + 8
const PATIENCE_MS = 4000

/** A seat in the room: keeps the state up to date and the clock set, and reconnects by itself. */
export class Session {
  readonly clock: RoomClock
  state: RoomState | null = null
  me: Musician | null = null
  musicians: Musician[] = []
  status: Status = 'connecting'
  /** Is there a stage screen in the room? */
  hosted = true

  private link: Link | null = null
  private readonly listeners = new Map<string, Set<(...args: never[]) => void>>()
  private attempts = 0
  private answered = 0
  private pingTimer = 0
  private retryTimer = 0
  private closed = false
  private hiddenAt = 0

  constructor(
    private readonly connect: Connect,
    readonly identity: Identity,
    /** A second session in the same tab shares the clock of the first. */
    private readonly shared?: RoomClock,
  ) {
    this.clock = shared ?? new RoomClock()
    document.addEventListener('visibilitychange', this.onVisibility)
    this.dial()
  }

  on<K extends keyof Events>(type: K, fn: (...args: Events[K]) => void): () => void {
    const set = this.listeners.get(type) ?? new Set()
    this.listeners.set(type, set)
    set.add(fn as never)
    return () => set.delete(fn as never)
  }

  send(message: ClientMessage): void {
    this.link?.send(JSON.stringify(message))
  }

  /** Room time, now. */
  now(): number {
    return this.clock.toRoom(performance.now())
  }

  close(): void {
    this.closed = true
    clearTimeout(this.pingTimer)
    clearTimeout(this.retryTimer)
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.link?.close()
  }

  private emit<K extends keyof Events>(type: K, ...args: Events[K]): void {
    for (const fn of this.listeners.get(type) ?? []) (fn as (...a: Events[K]) => void)(...args)
  }

  private setStatus(s: Status): void {
    if (this.status === s) return
    this.status = s
    this.emit('status', s)
  }

  private dial(): void {
    this.link = this.connect({
      open: () => this.send({ t: 'hello', v: PROTOCOL, ...this.identity }),
      message: (m) => this.receive(m),
      close: () => this.lost(),
    })
  }

  private lost(): void {
    clearTimeout(this.pingTimer)
    if (this.closed || this.status === 'refused') return
    this.setStatus('lost')
    // A listener may have closed the session on hearing the news.
    if (this.closed) return
    const wait = Math.min(8000, 300 * 2 ** this.attempts++) * (0.7 + Math.random() * 0.6)
    clearTimeout(this.retryTimer)
    this.retryTimer = window.setTimeout(() => this.dial(), wait)
  }

  private receive(m: ServerMessage): void {
    switch (m.t) {
      case 'welcome':
        this.attempts = 0
        this.state = m.state
        this.musicians = m.musicians
        this.hosted = m.hosted
        if (m.me) this.adopt(m.me)
        this.setStatus('open')
        this.resync()
        this.emit('welcome')
        this.emit('state', m.state)
        this.emit('musicians', m.musicians)
        return
      case 'refused':
        this.setStatus('refused')
        this.emit('refused', m.why)
        return
      case 'pong':
        this.pong(m)
        return
      case 'state':
        this.state = m.state
        this.emit('state', m.state)
        return
      case 'me':
        this.adopt(m.me)
        return
      case 'musicians':
        this.musicians = m.musicians
        this.emit('musicians', m.musicians)
        return
      case 'strokes':
        this.emit('strokes', m)
        return
      case 'tune':
        this.emit('tune', m)
        return
      case 'host':
        this.hosted = m.present
        this.emit('host', m.present)
        return
    }
  }

  /** We remember our seat, to find it again after a drop. */
  private adopt(me: Musician): void {
    this.me = me
    this.identity.want = me.instrument
    this.identity.name = me.name
    this.identity.trim = me.trim
    this.emit('me', me)
  }

  private resync(): void {
    // A session that shares an already settled clock only sends signs of life.
    this.answered = this.shared ? STEADY : 0
    this.ping()
  }

  /**
   * A ping only follows another once the answer is in: a blind burst while the server wakes up would
   * yield nothing but wrong measurements.
   */
  private ping = (): void => {
    this.send({ t: 'ping', c: performance.now() })
    clearTimeout(this.pingTimer)
    this.pingTimer = window.setTimeout(this.ping, PATIENCE_MS)
  }

  private pong(m: Extract<ServerMessage, { t: 'pong' }>): void {
    this.answered++
    if (!this.shared) {
      this.clock.add(m.c, m.s, performance.now())
      if (this.answered >= BURST) this.send({ t: 'clock', rtt: round(this.clock.rtt), err: round(this.clock.error) })
    }
    const wait = this.answered < BURST ? 70 : this.answered < STEADY ? 1500 : 9000
    clearTimeout(this.pingTimer)
    this.pingTimer = window.setTimeout(this.ping, wait)
  }

  private onVisibility = (): void => {
    if (document.hidden) {
      this.hiddenAt = performance.now()
      return
    }
    // During sleep, the local clock of some phones stops: old measurements lie.
    if (performance.now() - this.hiddenAt > 2000 && !this.shared) this.clock.reset()
    if (this.status === 'open') this.resync()
    else if (this.status === 'lost') {
      clearTimeout(this.retryTimer)
      this.dial()
    }
  }
}

const round = (v: number) => Math.round(Math.min(v, 99999) * 10) / 10
