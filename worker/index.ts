import { DurableObject } from 'cloudflare:workers'
import { Room, type Seat, type Snapshot, type Wire } from '../shared/room'

/** An empty room keeps its code for ten minutes: long enough for a reload or a tunnel. */
const KEEP_MS = 10 * 60 * 1000

/** One room = one Durable Object. It sleeps between two messages and wakes up without losing anything. */
export class ConcertHall extends DurableObject {
  private room!: Room
  private readonly wires = new Map<WebSocket, Wire>()

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env)
    ctx.blockConcurrencyWhile(async () => {
      this.room = this.open(await ctx.storage.get<Snapshot>('snapshot'))
      for (const ws of ctx.getWebSockets()) {
        this.room.connect(this.wire(ws), ws.deserializeAttachment() as Seat | null)
      }
    })
  }

  private open(snapshot?: Snapshot): Room {
    // Without waiting for the disk to confirm: that would hold back the answers to pings too, hence the clock.
    const save = (s: Snapshot) => void this.ctx.storage.put('snapshot', s, { allowUnconfirmed: true })
    return new Room(Date.now, Math.random, save, snapshot)
  }

  override async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    this.room.connect(this.wire(server))
    await this.ctx.storage.deleteAlarm()
    return new Response(null, { status: 101, webSocket: client })
  }

  override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    const wire = this.wires.get(ws)
    if (wire) this.room.receive(wire, message)
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.leave(ws)
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.leave(ws)
  }

  override async alarm(): Promise<void> {
    if (this.room.size > 0) return
    await this.ctx.storage.deleteAll()
    this.room = this.open()
  }

  private async leave(ws: WebSocket): Promise<void> {
    const wire = this.wires.get(ws)
    if (wire) this.room.disconnect(wire)
    this.wires.delete(ws)
    if (this.room.size === 0) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS)
  }

  private wire(ws: WebSocket): Wire {
    const wire: Wire = {
      send: (message) => {
        try {
          ws.send(JSON.stringify(message))
        } catch {
          // Connection already closed: the close event will clean up.
        }
      },
      close: () => ws.close(1000),
      remember: (seat) => ws.serializeAttachment(seat),
    }
    this.wires.set(ws, wire)
    return wire
  }
}

export default {
  fetch(request, _env, ctx): Response | Promise<Response> {
    const url = new URL(request.url)
    const code = /^\/ws\/([A-Z]{4})$/.exec(url.pathname)?.[1]
    if (!code) return new Response('Not found', { status: 404 })
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket expected', { status: 426 })
    const origin = request.headers.get('Origin')
    if (origin && URL.parse(origin)?.host !== url.host) return new Response('Origin refused', { status: 403 })
    const halls = ctx.exports.ConcertHall
    return halls.get(halls.idFromName(code)).fetch(request)
  },
} satisfies ExportedHandler
