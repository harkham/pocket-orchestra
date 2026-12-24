import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname, join, sep } from 'node:path'
import type { Duplex } from 'node:stream'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { type WebSocket, WebSocketServer } from 'ws'
import { Room, type Wire } from '../shared/room'

export interface Options {
  /** An empty room keeps its code for ten minutes: long enough for a reload or a tunnel. */
  keepMs?: number
  /** Beyond this many devices in all the rooms together, newcomers are turned away. */
  maxDevices?: number
  /** A device that has not answered a ping by the next one is gone. */
  pingMs?: number
}

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webm': 'audio/webm',
  '.woff2': 'font/woff2',
}
const SQUEEZED = /^(text|application)\/|svg/

interface Page {
  headers: Record<string, string>
  body: Buffer
  br?: Buffer
  gzip?: Buffer
}

/** The whole site is a few megabytes: it lives in memory, and no address can lead to any other file. */
function readSite(folder: string): Map<string, Page> {
  const pages = new Map<string, Page>()
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith('_')) continue
    const file = join(entry.parentPath, entry.name)
    const path = file.slice(folder.length).split(sep).join('/').replace(/^\/*/, '/')
    const type = TYPES[extname(file)] ?? 'application/octet-stream'
    const body = readFileSync(file)
    const page: Page = {
      headers: {
        'Content-Type': type,
        ETag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 20)}"`,
        // The names under /assets contain a fingerprint: those files never change.
        'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
      body,
    }
    if (SQUEEZED.test(type)) {
      page.headers.Vary = 'Accept-Encoding'
      page.br = brotliCompressSync(body)
      page.gzip = gzipSync(body)
    }
    pages.set(path.replace(/\/index\.html$/, '/'), page)
  }
  return pages
}

function answer(pages: Map<string, Page>, request: IncomingMessage, response: ServerResponse): void {
  const path = (request.url ?? '/').split('?', 1)[0] as string
  const plain = (status: number, text: string, headers = {}) =>
    void response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers }).end(text)

  if (request.method !== 'GET' && request.method !== 'HEAD') return plain(405, 'Method not allowed', { Allow: 'GET, HEAD' })
  if (path === '/healthz') return plain(200, 'ok')
  const page = pages.get(path)
  if (!page) return pages.has(`${path}/`) ? plain(301, '', { Location: `${path}/` }) : plain(404, 'Not found')
  if (request.headers['if-none-match']?.includes(page.headers.ETag as string))
    return void response.writeHead(304, page.headers).end()

  const accepted = String(request.headers['accept-encoding'] ?? '')
  const encoding = page.br && /\bbr\b/.test(accepted) ? 'br' : page.gzip && /\bgzip\b/.test(accepted) ? 'gzip' : null
  const body = (encoding && page[encoding]) || page.body
  response.writeHead(200, {
    ...page.headers,
    ...(encoding && { 'Content-Encoding': encoding }),
    'Content-Length': body.length,
  })
  response.end(request.method === 'HEAD' ? undefined : body)
}

/** A clock that never jumps, even when the computer sets its own right in the middle of a concert. */
const now = () => performance.timeOrigin + performance.now()

function isSameSite({ headers }: IncomingMessage): boolean {
  return !headers.origin || URL.parse(headers.origin)?.host === headers.host
}

/** The site and its rooms in a single process, for a server of one's own. The rooms live in memory. */
export function createSite(folder: string, options: Options = {}): Server {
  const { keepMs = 10 * 60 * 1000, maxDevices = 2000, pingMs = 25_000 } = options
  const pages = readSite(folder)
  const rooms = new Map<string, Room>()
  const closing = new Map<string, NodeJS.Timeout>()
  const alive = new WeakSet<WebSocket>()
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 })
  const http = createServer((request, response) => answer(pages, request, response))

  function enter(ws: WebSocket, code: string): void {
    clearTimeout(closing.get(code))
    closing.delete(code)
    const room = rooms.get(code) ?? new Room(now)
    rooms.set(code, room)
    const wire: Wire = {
      send: (message) => {
        if (ws.readyState !== ws.OPEN) return
        // Out of reach but not yet declared gone: its messages must not pile up here.
        if (ws.bufferedAmount > 1_000_000) ws.terminate()
        else ws.send(JSON.stringify(message))
      },
      close: () => ws.close(1000),
    }
    room.connect(wire)
    alive.add(ws)
    ws.on('pong', () => alive.add(ws))
    ws.on('message', (data) => {
      alive.add(ws)
      room.receive(wire, String(data))
    })
    // A close event always follows.
    ws.on('error', () => {})
    ws.on('close', () => {
      room.disconnect(wire)
      if (room.size > 0) return
      clearTimeout(closing.get(code))
      const end = () => {
        rooms.delete(code)
        closing.delete(code)
      }
      closing.set(code, setTimeout(end, keepMs).unref())
    })
  }

  http.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    socket.on('error', () => socket.destroy())
    const code = /^\/ws\/([A-Z]{4})$/.exec(request.url ?? '')?.[1]
    if (!code) return refuse('404 Not Found')
    if (!isSameSite(request)) return refuse('403 Forbidden')
    if (sockets.clients.size >= maxDevices) return refuse('503 Service Unavailable')
    sockets.handleUpgrade(request, socket, head, (ws) => enter(ws, code))
  })

  const pulse = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.delete(ws)) ws.terminate()
      else ws.ping()
    }
  }, pingMs).unref()

  http.on('close', () => {
    clearInterval(pulse)
    for (const timer of closing.values()) clearTimeout(timer)
  })
  const close = http.close.bind(http)
  // The pages know how to come back: they are told to do so, rather than left waiting.
  http.close = (done) => {
    for (const ws of sockets.clients) ws.close(1012)
    return close(done)
  }
  return http
}
