import { CASTING, type InstrumentId } from './instruments'
import { PIECES, piece } from './music/pieces'
import { pickName } from './names'
import {
  type ClientMessage,
  MAX_PLAYERS,
  MAX_WATCHERS,
  type Musician,
  PROTOCOL,
  parseClientMessage,
  type RoomState,
  type ServerMessage,
} from './protocol'
import * as transport from './transport'

/** What to remember of a connection if the server falls asleep between two messages. */
export type Seat = { role: 'host' } | { role: 'player'; musician: Musician }

/** A wire to a device: a WebSocket on the server, a plain function call when solo. */
export interface Wire {
  send(message: ServerMessage): void
  close(): void
  /** Stores the seat taken (it survives the hibernation of the Durable Object). */
  remember?(seat: Seat): void
}

export interface Snapshot {
  key: string
  state: RoomState
}

interface Peer {
  wire: Wire
  seat: Seat | null
  /** Token bucket: 60 messages in reserve, 30 more per second. */
  tokens: number
  refilledAt: number
  seenAt: number
}

const TUNE_DELAY = 1500
const TUNE_EVERY = 700
/** A phone gives a sign of life every 9 s. Past this silence, it has lost the network without being able to say so. */
const SILENCE_MS = 30_000
const SWEEP_MS = 5000

/**
 * A concert room. It depends on neither the network nor the platform: the same class runs in a Durable
 * Object when people play together, and in the tab when someone is alone.
 */
export class Room {
  private readonly peers = new Map<Wire, Peer>()
  private key: string | null
  private state: RoomState
  private sweptAt = 0
  private announcedAt = 0

  constructor(
    private readonly now: () => number,
    private readonly random: () => number = Math.random,
    private readonly save: (snapshot: Snapshot) => void = () => {},
    snapshot?: Snapshot,
  ) {
    this.key = snapshot?.key ?? null
    const first = PIECES[0] as (typeof PIECES)[number]
    this.state = snapshot?.state ?? { segments: [{ t: 0, beat: 0, bpm: 0, piece: first.id }], bpm: first.bpm, dynamics: 0.7 }
  }

  get size(): number {
    return this.peers.size
  }

  private get hosted(): boolean {
    return [...this.peers.values()].some((p) => p.seat?.role === 'host')
  }

  connect(wire: Wire, seat: Seat | null = null): void {
    const now = this.now()
    this.peers.set(wire, { wire, seat, tokens: 60, refilledAt: now, seenAt: now })
  }

  disconnect(wire: Wire): void {
    const peer = this.peers.get(wire)
    if (!peer) return
    this.peers.delete(wire)
    if (peer.seat?.role === 'player') this.announceMusicians()
    if (peer.seat?.role === 'host') this.announceHost()
  }

  receive(wire: Wire, raw: unknown): void {
    const peer = this.peers.get(wire)
    if (!peer) return
    peer.seenAt = this.now()
    this.sweep()
    if (!this.allow(peer)) return
    const message = parseClientMessage(raw)
    if (!message) return
    if (message.t === 'ping') return wire.send({ t: 'pong', c: message.c, s: this.now() })
    if (message.t === 'hello') return this.hello(peer, message)
    if (peer.seat?.role === 'player') this.fromPlayer(peer, peer.seat.musician, message)
    else if (peer.seat?.role === 'host') this.fromHost(message)
  }

  private sweep(): void {
    const now = this.now()
    if (now - this.sweptAt < SWEEP_MS) return
    this.sweptAt = now
    for (const { wire, seat, seenAt } of [...this.peers.values()]) {
      // A stage in the background can stay quiet for a long time without being gone.
      if (seat?.role === 'host' || now - seenAt < SILENCE_MS) continue
      this.disconnect(wire)
      wire.close()
    }
  }

  private allow(peer: Peer): boolean {
    const now = this.now()
    peer.tokens = Math.min(60, peer.tokens + ((now - peer.refilledAt) * 30) / 1000)
    peer.refilledAt = now
    if (peer.tokens < 1) return false
    peer.tokens--
    return true
  }

  private hello(peer: Peer, m: Extract<ClientMessage, { t: 'hello' }>): void {
    const refuse = (why: Extract<ServerMessage, { t: 'refused' }>['why']) => {
      peer.wire.send({ t: 'refused', why })
      this.peers.delete(peer.wire)
      peer.wire.close()
    }
    if (peer.seat) return
    if (m.v !== PROTOCOL) return refuse('version')

    if (m.role === 'host') {
      if (!m.key || (this.key !== null && this.key !== m.key)) return refuse('taken')
      if (this.key === null) {
        this.key = m.key
        this.persist()
      }
      this.seat(peer, { role: 'host' })
      peer.wire.send({ t: 'welcome', me: null, state: this.state, musicians: this.musicians(), hosted: true })
      this.announceHost()
      return
    }

    if (this.key === null) return refuse('empty')
    // A phone that reconnects replaces its former connection.
    for (const other of [...this.peers.values()]) {
      if (other !== peer && other.seat?.role === 'player' && other.seat.musician.id === m.id) {
        this.peers.delete(other.wire)
        other.wire.close()
      }
    }
    const others = this.musicians()
    if (others.length >= MAX_PLAYERS) return refuse('full')
    const taken = new Set(others.map((o) => o.name))
    const musician: Musician = {
      id: m.id,
      name: m.name && !taken.has(m.name) ? m.name : pickName(taken, this.random),
      instrument: m.want ?? this.cast(others),
      ready: m.ready === true,
      live: false,
      afar: m.afar === true,
      watch: m.watch === true && this.canWatch(others),
      trim: m.trim ?? 0,
      rtt: 0,
      err: 0,
    }
    this.seat(peer, { role: 'player', musician })
    peer.wire.send({ t: 'welcome', me: musician, state: this.state, musicians: this.musicians(), hosted: this.hosted })
    this.announceMusicians()
  }

  private fromPlayer(peer: Peer, me: Musician, m: ClientMessage): void {
    switch (m.t) {
      case 'ready':
        return this.update(peer, { ...me, ready: m.on, live: me.live && m.on })
      case 'swap':
        return this.update(peer, { ...me, instrument: m.instrument, live: false })
      case 'place': {
        const others = this.musicians().filter((o) => o.id !== me.id)
        return this.update(peer, { ...me, afar: m.afar, watch: m.watch && this.canWatch(others) })
      }
      case 'live':
        return this.update(peer, { ...me, live: m.on })
      case 'clock':
        this.seat(peer, { role: 'player', musician: { ...me, rtt: m.rtt, err: m.err } })
        // Mere statistics for the backstage panel: no need to flood the podium.
        if (this.now() - this.announcedAt > 1000) this.announceMusicians()
        return
      case 'strokes':
        return this.toWatchers({ t: 'strokes', id: me.id, at: m.at, s: m.s })
    }
  }

  private fromHost(m: ClientMessage): void {
    const { segments } = this.state
    const now = this.now()
    switch (m.t) {
      case 'start':
        return this.change({ segments: transport.start(segments, now, this.state.bpm) })
      case 'stop':
        return this.change({ segments: transport.stop(segments, now) })
      case 'tempo':
        return this.change({ segments: transport.retime(segments, now, m.bpm), bpm: m.bpm })
      case 'piece':
        return this.change({ segments: transport.changePiece(segments, now, m.id), bpm: piece(m.id).bpm })
      case 'dynamics':
        return this.change({ dynamics: m.v })
      case 'tune': {
        this.fromHost({ t: 'stop' })
        const order = [
          'host',
          ...this.musicians()
            // From the other end of the world, the microphone would not hear them.
            .filter((p) => p.ready && !p.afar)
            .map((p) => p.id),
        ]
        return this.broadcast({ t: 'tune', at: now + TUNE_DELAY, every: TUNE_EVERY, order })
      }
      case 'trims':
        for (const peer of this.peers.values()) {
          if (peer.seat?.role !== 'player') continue
          const ms = m.ms[peer.seat.musician.id]
          if (ms === undefined) continue
          this.seat(peer, { role: 'player', musician: { ...peer.seat.musician, trim: ms } })
          peer.wire.send({ t: 'me', me: peer.seat.musician })
        }
        return this.announceMusicians()
    }
  }

  private canWatch(others: readonly Musician[]): boolean {
    return others.filter((o) => o.watch).length < MAX_WATCHERS
  }

  /** The least represented instrument, in casting order. */
  private cast(others: readonly Musician[]): InstrumentId {
    let best = CASTING[0] as InstrumentId
    let fewest = Number.POSITIVE_INFINITY
    for (const id of CASTING) {
      const n = others.filter((o) => o.instrument === id).length
      if (n < fewest) {
        fewest = n
        best = id
      }
    }
    return best
  }

  private musicians(): Musician[] {
    const out: Musician[] = []
    for (const { seat } of this.peers.values()) if (seat?.role === 'player') out.push(seat.musician)
    return out
  }

  private seat(peer: Peer, seat: Seat): void {
    peer.seat = seat
    peer.wire.remember?.(seat)
  }

  private update(peer: Peer, musician: Musician): void {
    this.seat(peer, { role: 'player', musician })
    peer.wire.send({ t: 'me', me: musician })
    this.announceMusicians()
  }

  private change(patch: Partial<RoomState>): void {
    this.state = { ...this.state, ...patch }
    this.persist()
    this.broadcast({ t: 'state', state: this.state })
  }

  private persist(): void {
    if (this.key !== null) this.save({ key: this.key, state: this.state })
  }

  private announceMusicians(): void {
    this.announcedAt = this.now()
    this.toWatchers({ t: 'musicians', musicians: this.musicians() })
  }

  private announceHost(): void {
    const present = this.hosted
    for (const p of this.peers.values()) if (p.seat?.role === 'player') p.wire.send({ t: 'host', present })
  }

  /** To the stage, and to the musicians who follow what the others do. */
  private toWatchers(message: ServerMessage): void {
    for (const { seat, wire } of this.peers.values())
      if (seat?.role === 'host' || (seat?.role === 'player' && seat.musician.watch)) wire.send(message)
  }

  private broadcast(message: ServerMessage): void {
    for (const p of this.peers.values()) if (p.seat) p.wire.send(message)
  }
}
