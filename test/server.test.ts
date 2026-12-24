import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import { createSite, type Options } from '../server/server'
import { PROTOCOL, type ServerMessage } from '../shared/protocol'

const folder = mkdtempSync(join(tmpdir(), 'tutti-'))
let site: Server
let port = 0

beforeAll(() => {
  for (const f of ['fr', 'assets']) mkdirSync(join(folder, f))
  writeFileSync(join(folder, 'index.html'), '<h1>Tutti</h1>'.repeat(50))
  writeFileSync(join(folder, 'fr/index.html'), 'bonjour')
  writeFileSync(join(folder, 'assets/main-1a2b.js'), 'play()')
  writeFileSync(join(folder, '_headers'), 'private')
  return () => rmSync(folder, { recursive: true })
})
afterEach(() => new Promise<void>((done) => void site.close(() => done())))

async function open(options?: Options): Promise<void> {
  site = createSite(folder, options)
  await new Promise<void>((done) => void site.listen(0, '127.0.0.1', done))
  port = (site.address() as AddressInfo).port
}
const get = (path: string, init?: RequestInit) => fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual', ...init })

/** The status given to an address sent as is: fetch would tidy it up first. */
const raw = (path: string) =>
  new Promise((done) => request({ port, host: '127.0.0.1', path }, (r) => done(r.resume().statusCode)).end())

class Device {
  readonly inbox: ServerMessage[] = []
  readonly ws: WebSocket
  constructor(path = '/ws/BRVS', origin?: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { origin })
    this.ws.on('message', (data) => this.inbox.push(JSON.parse(String(data))))
  }
  /** Resolves with “open”, or with the status of the refusal. */
  outcome = () =>
    new Promise<string>((done) => {
      this.ws.on('open', () => done('open'))
      this.ws.on('error', (e) => done(/\d{3}/.exec(e.message)?.[0] ?? e.message))
    })
  closed = () => new Promise<number>((done) => void this.ws.on('close', done))
  async hello(role: 'host' | 'player', more = {}) {
    if (this.ws.readyState !== WebSocket.OPEN) await this.outcome()
    this.ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL, role, id: role, ...more }))
    return this.next('welcome', 'refused')
  }
  next = (...types: ServerMessage['t'][]) =>
    expect
      .poll(() => this.inbox.find((m) => types.includes(m.t)))
      .toBeTruthy()
      .then(() => this.inbox.find((m) => types.includes(m.t)))
}

it('serves the site, in both languages', async () => {
  await open()
  const page = await get('/', { headers: { 'Accept-Encoding': 'gzip, br' } })
  expect([page.status, page.headers.get('content-type'), page.headers.get('cache-control')]).toEqual([
    200,
    'text/html; charset=utf-8',
    'no-cache',
  ])
  expect(page.headers.get('content-encoding')).toBe('br')
  expect(await page.text()).toContain('<h1>Tutti</h1>')
  expect(await (await get('/fr/')).text()).toBe('bonjour')
  expect((await get('/fr')).headers.get('location')).toBe('/fr/')
  expect((await get('/assets/main-1a2b.js')).headers.get('cache-control')).toContain('immutable')
  expect((await get('/', { headers: { 'If-None-Match': page.headers.get('etag') as string } })).status).toBe(304)
  expect((await get('/healthz')).status).toBe(200)
})

it('serves nothing else', async () => {
  await open()
  for (const path of ['/nothing', '/_headers', '/../server.ts', '/%2e%2e/server.ts', '/ws/BRVS', '//'])
    expect(await raw(path)).toBe(404)
  expect((await get('/', { method: 'POST' })).status).toBe(405)
})

it('brings a phone into the room of the stage, and into no other', async () => {
  await open()
  const stage = new Device()
  expect(await stage.hello('host', { key: 'k' })).toMatchObject({ t: 'welcome' })
  const phone = new Device()
  expect(await phone.hello('player')).toMatchObject({ t: 'welcome', hosted: true, me: { instrument: 'harp' } })
  await expect.poll(() => stage.inbox.at(-1)).toMatchObject({ t: 'musicians', musicians: [{ id: 'player' }] })
  phone.ws.close()
  await expect.poll(() => stage.inbox.at(-1)).toEqual({ t: 'musicians', musicians: [] })
  expect(await new Device('/ws/ZZZZ').hello('player')).toEqual({ t: 'refused', why: 'empty' })
})

it('refuses other sites, other addresses and crowds', async () => {
  await open({ maxDevices: 1 })
  expect(await new Device('/ws/BRVS', 'https://elsewhere.example').outcome()).toBe('403')
  expect(await new Device('/ws/nope').outcome()).toBe('404')
  expect(await new Device('/ws/BRVS', `http://127.0.0.1:${port}`).outcome()).toBe('open')
  expect(await new Device().outcome()).toBe('503')
})

it('survives a message too long, and hangs up on whoever sent it', async () => {
  await open()
  const device = new Device()
  await device.outcome()
  device.ws.send('x'.repeat(20_000))
  expect(await device.closed()).toBe(1009)
  expect(await new Device().outcome()).toBe('open')
})

it('keeps the code of an empty room for a while, then gives it back', async () => {
  await open({ keepMs: 300 })
  const first = new Device()
  await first.hello('host', { key: 'mine' })
  first.ws.close()
  await first.closed()
  const thief = new Device()
  expect(await thief.hello('host', { key: 'other' })).toEqual({ t: 'refused', why: 'taken' })
  await new Promise((r) => setTimeout(r, 600))
  expect(await new Device().hello('host', { key: 'other' })).toMatchObject({ t: 'welcome' })
})

it('goes on with the concert after a restart, whoever comes back first', async () => {
  const roomsFile = join(folder, 'rooms.json')
  await open({ roomsFile })
  const stage = new Device()
  await stage.hello('host', { key: 'k' })
  stage.ws.send(JSON.stringify({ t: 'tempo', bpm: 63 }))
  await stage.next('state')
  await new Promise<void>((done) => void site.close(() => done()))

  await open({ roomsFile })
  expect(await new Device().hello('player')).toMatchObject({ t: 'welcome', hosted: false, state: { bpm: 63 } })
  expect(await new Device().hello('host', { key: 'other' })).toEqual({ t: 'refused', why: 'taken' })
  expect(await new Device().hello('host', { key: 'k' })).toMatchObject({ t: 'welcome', state: { bpm: 63 } })
})

it('starts all the same when the rooms cannot be read', async () => {
  const roomsFile = join(folder, 'damaged.json')
  writeFileSync(roomsFile, '{"BRVS":')
  const complaint = vi.spyOn(console, 'error').mockReturnValue()
  await open({ roomsFile })
  expect(complaint).toHaveBeenCalledOnce()
  expect(await new Device().hello('host', { key: 'k' })).toMatchObject({ t: 'welcome' })
})

it('lets go of a device that no longer answers', async () => {
  await open({ pingMs: 60 })
  const [awake, gone] = [new Device(), new Device()]
  await Promise.all([awake.outcome(), gone.outcome()])
  const closed = gone.closed()
  // Out of reach: it sees no ping, so it answers none.
  gone.ws.pause()
  await new Promise((r) => setTimeout(r, 300))
  gone.ws.resume()
  await closed
  expect(awake.ws.readyState).toBe(WebSocket.OPEN)
})
