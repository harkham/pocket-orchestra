import { renderSVG } from 'uqr'
import { INSTRUMENTS, type InstrumentId } from '../../shared/instruments'
import { PIECES, piece } from '../../shared/music/pieces'
import type { ClientMessage, RoomState } from '../../shared/protocol'
import { Room } from '../../shared/room'
import { BPM_MAX, BPM_MIN } from '../../shared/transport'
import { AudioEngine } from '../audio/engine'
import { type Chair, heartbeat, Performer } from '../audio/performer'
import { Sampler } from '../audio/sampler'
import { decimal, languageSwitch, onLanguage, t } from '../i18n'
import { type Connect, inTab, overWebSocket, Session } from '../net/session'
import { createPlayer, type PlayerView } from '../player/player'
import { SITE } from '../site'
import { DEEP, PALE } from '../ui/color'
import { build, randomId, setText, store, throttle } from '../ui/dom'
import { backstage, colophon, HERE } from './backstage'
import { Scene } from './scene'
import { type Hall, sectionOf } from './seating'
import { tune } from './tuning'

/** Without vowels, chance cannot spell a word one would regret projecting. */
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'
/** How long a visitor who asked for music waits for the server. Past that, the orchestra starts in the tab. */
const SERVER_PATIENCE_MS = 2500

/** On plain file hosting no phone can join: “Invite” leads to what it takes to open a room of one's own. */
const ELSEWHERE = !__SERVER__ && __REPOSITORY__ !== ''

const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => LETTERS[b % LETTERS.length]).join('')

/** The word the conductor would write on the score. */
function tempoName(bpm: number): string {
  if (bpm < 60) return 'Largo'
  if (bpm < 76) return 'Adagio'
  if (bpm < 98) return 'Andante'
  if (bpm < 120) return 'Moderato'
  if (bpm < 156) return 'Allegro'
  if (bpm < 178) return 'Vivace'
  return 'Presto'
}

const DYNAMICS: [number, string, string][] = [
  [0.1, 'pp', 'pianissimo'],
  [0.28, 'p', 'piano'],
  [0.46, 'mp', 'mezzo-piano'],
  [0.64, 'mf', 'mezzo-forte'],
  [0.84, 'f', 'forte'],
  [1.01, 'ff', 'fortissimo'],
]
const dynamicsName = (v: number) => DYNAMICS.find(([max]) => v < max) ?? (DYNAMICS[5] as (typeof DYNAMICS)[number])

/** The silent preview, before the visitor starts the sound: the canon, at its fullest. */
function previewState(): RoomState {
  const canon = piece('canon')
  return { segments: [{ t: performance.now(), beat: 80, bpm: canon.bpm, piece: 'canon' }], bpm: canon.bpm, dynamics: 0.75 }
}

/** Whoever plays on the very screen of the stage. */
interface Guest {
  session: Session
  /** Their instrument, once the room has given them the seat. */
  view: PlayerView | null
  /** Where the focus was, to give it back afterwards. */
  from: Element | null
}

export function mountStage(app: HTMLElement): void {
  const { root, $ } = build<HTMLElement>(`
    <main class="stage">
      <canvas data-ref="canvas" aria-hidden="true"></canvas>
      <header class="stage-title" data-ref="title">
        <h1 data-ref="masthead"></h1>
      </header>

      <div class="podium" data-ref="podium">
        <button type="button" class="podium-start" data-ref="start">
          <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M11 6v28l24-14z"/></svg>
          <span data-ref="startLabel"></span>
        </button>
        <div class="podium-door" data-ref="door" hidden>
          <a data-ref="qr" target="_blank" rel="noopener"></a>
          <p><span class="sr" data-ref="codeLabel"></span><strong data-ref="code"></strong></p>
        </div>
        <button type="button" class="podium-play" data-ref="podiumPlay" hidden></button>
      </div>

      <fieldset class="pieces" data-ref="pieces">
        <legend class="sr" data-ref="pieceLegend"></legend>
      </fieldset>

      <section class="conduct" data-ref="conduct">
        <button type="button" class="play" data-ref="play"></button>
        <div class="dial">
          <p><label for="dynamics" data-ref="dynamicsLabel"></label> <output aria-hidden="true" data-ref="dynamicsName"></output></p>
          <input type="range" min="0" max="1" step="0.01" id="dynamics" data-ref="dynamics" class="hairpin">
        </div>
        <div class="dial">
          <p><label for="tempo" data-ref="tempoLabel"></label> <output aria-hidden="true" data-ref="tempoName"></output></p>
          <input type="range" min="${BPM_MIN}" max="${BPM_MAX}" step="1" id="tempo" data-ref="tempo" class="beats">
        </div>
      </section>

      <nav class="tools" data-ref="tools">
        <p class="tagline" data-ref="tagline"></p>
        <p class="count" data-ref="count" role="status"></p>
        <button type="button" data-ref="invite" hidden></button>
        <button type="button" data-ref="tune"></button>
        <button type="button" data-ref="backstage" aria-expanded="false"></button>
        <button type="button" data-ref="full"></button>
        <button type="button" data-ref="language"></button>
      </nav>

      <ul class="seats sr" data-ref="seats"></ul>

      <aside class="backstage" data-ref="panel" hidden>
        <div data-ref="measures"></div>
        <p class="colophon" data-ref="colophon"></p>
      </aside>

      <dialog class="note" data-ref="tuneDialog" aria-labelledby="tune-title">
        <h2 id="tune-title" data-ref="tuneTitle"></h2>
        <p data-ref="tuneText"></p>
        <ol data-ref="tuneList"></ol>
        <div class="note-actions">
          <button type="button" class="primary" data-ref="tuneGo"></button>
          <button type="button" data-ref="tuneClose"></button>
        </div>
      </dialog>
      <dialog class="note note-invite" data-ref="inviteDialog">
        <a data-ref="inviteQr"></a>
        <p data-ref="inviteText"></p>
        <div class="note-actions">
          <button type="button" class="primary" data-ref="share"></button>
          <a class="primary" data-ref="howTo" target="_blank" rel="noopener" hidden></a>
          <button type="button" data-ref="inviteClose"></button>
        </div>
      </dialog>
    </main>`)
  app.replaceChildren(root)

  const engine = new AudioEngine('large')
  const sampler = new Sampler(engine)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const preview = previewState()
  let session!: Session
  let connect!: Connect
  let started = false
  let online = false
  /** The room's code, once it has let us in. */
  let code: string | null = null
  let guest: Guest | null = null

  const playing = () => (session?.state?.segments.at(-1)?.bpm ?? 0) > 0
  /** Reloaded in the middle of a concert, the stage shows what the room is playing, not the preview. */
  const real = () => started || playing()
  const scene = new Scene($<HTMLCanvasElement>('canvas'), {
    now: () => (real() ? session.now() : calm ? (preview.segments[0]?.t ?? 0) + 2310 : performance.now()),
    state: () => (real() ? session.state : preview),
  })
  const performer = new Performer(
    engine,
    sampler,
    (local) => session.clock.toRoom(local),
    () => session?.state ?? null,
  )
  const chairs = new Map<InstrumentId, Chair>()
  let hall: Hall = scene.hall

  // ——— The room ———

  const key = store.get<string>('key') ?? randomId(24)
  store.set('key', key)

  /** The server's room, when it is so slow to answer that the orchestra started in the tab without it. */
  let awaited: Session | null = null
  /** The instrument a visitor clicked before the room answered, or was playing when another room took over. */
  let wish: InstrumentId | null = null

  /** Orders the conductor gave before the room answered: they leave as soon as it is there. */
  const waiting = new Map<string, ClientMessage>()
  function direct(order: ClientMessage): void {
    if (session.status === 'open') session.send(order)
    else waiting.set(order.t, order)
  }

  /** Opens a room and puts it on stage: the server's, under the code `wanted`, or one that runs in this tab. */
  function open(wanted: string | null, link: Connect): void {
    const room = new Session(link, { role: 'host', id: 'host', key })
    room.on('musicians', showMusicians)
    room.on('state', showState)
    room.on('strokes', (m) => scene.addStrokes(m.id, m.s))
    room.on('welcome', () => {
      if (room === awaited) relieve(room, link)
      for (const order of waiting.values()) room.send(order)
      waiting.clear()
      if (wanted !== null) {
        store.set('code', wanted)
        code = wanted
        showDoor()
      }
      if (wish) void sit(wish)
      wish = null
    })
    room.on('refused', (why) => {
      if (room === awaited) return stopWaiting()
      // The server has moved on to another version: it would refuse every other room too.
      if (why === 'version') return
      const fresh = makeCode()
      open(fresh, overWebSocket(fresh))
    })
    room.on('status', (s) => {
      if (s !== 'lost' || room.state !== null) showMusicians()
      else if (room === awaited) stopWaiting()
      else playAlone()
    })
    take(room, link, wanted !== null)
  }

  /** Puts a room on stage in place of the one before. */
  function take(room: Session, link: Connect, onServer: boolean): void {
    wish = guest?.session.identity.want ?? wish
    leave()
    if (session !== awaited) session?.close()
    session = room
    connect = link
    online = onServer
    code = null
    showDoor()
  }

  /** No server behind this page (GitHub Pages, for instance), or too slow a one: the same room runs in the tab. */
  function playAlone(): void {
    awaited = session?.status === 'connecting' ? session : null
    open(null, inTab(new Room(() => performance.timeOrigin + performance.now())))
  }

  function stopWaiting(): void {
    awaited?.close()
    awaited = null
    showMusicians()
  }

  /** The server was only slow. The concert moves there, unless another one is already going on in that room. */
  function relieve(room: Session, link: Connect): void {
    const tab = session.state
    awaited = null
    performer.reset()
    take(room, link, true)
    const last = tab?.segments.at(-1)
    if (!tab || !last || playing()) return
    direct({ t: 'piece', id: last.piece })
    direct({ t: 'tempo', bpm: tab.bpm })
    direct({ t: 'dynamics', v: tab.dynamics })
    if (last.bpm > 0) direct({ t: 'start' })
  }

  function showDoor(): void {
    $('invite').hidden = code === null && !ELSEWHERE
    arrangePodium()
    if (ELSEWHERE) {
      const { why, how, guide } = t.stage.elsewhere
      for (const ref of ['inviteQr', 'share']) $(ref).hidden = true
      $('howTo').hidden = false
      $<HTMLAnchorElement>('howTo').href = __REPOSITORY__ + guide
      setText($('howTo'), how)
      setText($('inviteText'), why)
    }
    if (code === null) return
    const address = new URL(`#${code}`, SITE)
    if (__LAN__ && /^(localhost|127\.)/.test(address.hostname)) address.hostname = __LAN__
    const url = address.href
    const svg = renderSVG(url, { ecc: 'M', border: 0, blackColor: DEEP, whiteColor: PALE })
    for (const ref of ['qr', 'inviteQr']) {
      $<HTMLAnchorElement>(ref).href = url
      $(ref).innerHTML = svg
    }
    setText($('code'), code)
    setText($('inviteText'), t.stage.scan(code))
    $('share').onclick = async () => {
      try {
        if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: t.name, url })
        else {
          await navigator.clipboard.writeText(url)
          setText($('share'), t.stage.copied)
          setTimeout(() => setText($('share'), t.stage.text.share), 1800)
        }
      } catch {
        setText($('inviteText'), url)
      }
    }
  }

  // ——— The podium, at the center of the arcs ———

  const portrait = () => hall.portrait
  function arrangePodium(): void {
    const door = code !== null && !portrait()
    $('start').hidden = started
    $('door').hidden = !started || !door
    $('podiumPlay').hidden = !started || door
  }

  scene.onLayout = (h) => {
    hall = h
    const s = root.style
    s.setProperty('--cx', `${h.cx}px`)
    s.setProperty('--cy', `${h.cy}px`)
    s.setProperty('--podium', `${h.podium}px`)
    arrangePodium()
  }
  const measure = () => {
    // From the whole page. The scene alone shrinks when someone plays beside it: it would dither forever.
    const portrait = root.clientWidth < root.clientHeight * 1.05
    root.classList.toggle('is-portrait', portrait)
    const { offsetTop, offsetHeight } = $('title')
    // Upright, the orchestra fills the screen until the concert starts, then steps back to let the controls in.
    const bottom = started ? 214 : root.clientHeight - $('tools').offsetTop + 14
    scene.setFrame(portrait ? { portrait, top: offsetTop + offsetHeight, bottom } : { portrait, top: 26, bottom: 84 })
  }
  const sizes = new ResizeObserver(measure)
  sizes.observe(root)
  // Its welcome line wraps differently from one language to the other.
  sizes.observe($('tools'))

  // ——— Musicians ———

  const seats = new Map(
    INSTRUMENTS.map(({ id }) => {
      const li = document.createElement('li')
      const b = document.createElement('button')
      b.type = 'button'
      b.onclick = () => void sit(id)
      b.onfocus = () => (scene.hover = id)
      b.onblur = () => (scene.hover = null)
      li.append(b)
      $('seats').append(li)
      return [id, b] as const
    }),
  )

  function showMusicians(): void {
    const list = session.musicians
    scene.setMusicians(list)
    for (const [id, chair] of chairs) {
      // A phone holds this chair: the screen leaves it the part, and takes it back if the phone falls asleep.
      if (list.some((m) => m.instrument === id && m.ready)) performer.pause(chair)
      else chair.playing = true
    }
    const phones = list.filter((m) => m.id !== guest?.session.identity.id)
    const outdated = session.status === 'refused'
    const lost = session.status === 'lost' && session.state !== null
    root.classList.toggle('is-lost', lost || outdated)
    let count = ''
    if (outdated) count = t.stage.outdated
    else if (lost) count = t.stage.lost
    else if (phones.length > 0) count = t.stage.phones(phones.length)
    else if (awaited) count = t.stage.awaited
    else if (session.state) count = online ? t.stage.noPhones : t.stage.solo
    setText($('count'), count)
    $('tune').hidden = !online || !phones.some((m) => m.ready)
    let tagline = __SERVER__ ? t.stage.welcome : t.stage.welcomeAlone
    if (guest?.view) tagline = t.stage.guest
    else if (started) tagline = online && !portrait() ? t.stage.scanOrClick : t.stage.pick
    setText($('tagline'), tagline)
    if (!$('panel').hidden) showBackstage()
  }

  /** Takes a seat on this very screen. To the room, it is a musician like any other. */
  async function sit(id: InstrumentId): Promise<void> {
    const from = document.activeElement
    if (!started) await start()
    if (session.state === null) {
      wish = id
      return
    }
    if (guest) return guest.session.send({ t: 'swap', instrument: id })
    const seat = new Session(connect, { role: 'player', id: HERE + randomId(8), want: id, ready: true }, session.clock)
    const mine: Guest = { session: seat, view: null, from }
    guest = mine
    seat.on('refused', leave)
    const off = seat.on('welcome', () => {
      off()
      const view = createPlayer({ session: seat, engine, sampler, onClose: leave })
      mine.view = view
      root.append(view.root)
      root.classList.add('has-guest')
      view.root.tabIndex = -1
      view.root.focus({ preventScroll: true })
      showMusicians()
    })
  }
  function leave(): void {
    if (!guest) return
    const { session: seat, view, from } = guest
    guest = null
    view?.dispose()
    seat.close()
    root.classList.remove('has-guest')
    if (from instanceof HTMLElement) from.focus({ preventScroll: true })
    showMusicians()
  }

  const canvas = scene.canvas
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect()
    scene.hover = e.pointerType === 'mouse' ? scene.instrumentAt(e.clientX - r.left, e.clientY - r.top) : null
    canvas.style.cursor = scene.hover ? 'pointer' : ''
    canvas.title = scene.hover ? t.stage.playThe(t.instruments[scene.hover].the) : ''
  })
  canvas.addEventListener('pointerleave', () => (scene.hover = null))
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect()
    const id = scene.instrumentAt(e.clientX - r.left, e.clientY - r.top)
    if (id) void sit(id)
  })

  // ——— Conducting ———

  async function start(): Promise<void> {
    if (started) return
    started = true
    arrangePodium()
    measure()
    await engine.unlock()
    root.classList.add('is-started')
    showMusicians()
    direct({ t: 'start' })
    setTimeout(() => session.status === 'connecting' && playAlone(), SERVER_PATIENCE_MS)
  }
  const toggle = () => {
    void engine.unlock()
    direct({ t: playing() ? 'stop' : 'start' })
  }
  $('start').onclick = () => void start()
  $('play').onclick = toggle
  $('podiumPlay').onclick = toggle

  const dynamics = $<HTMLInputElement>('dynamics')
  const tempo = $<HTMLInputElement>('tempo')
  const sendDynamics = throttle((v: number) => direct({ t: 'dynamics', v }), 90)
  const sendTempo = throttle((bpm: number) => direct({ t: 'tempo', bpm }), 120)
  dynamics.oninput = () => {
    showDials()
    engine.setDynamics(dynamics.valueAsNumber)
    sendDynamics(dynamics.valueAsNumber)
  }
  tempo.oninput = () => {
    showDials()
    sendTempo(tempo.valueAsNumber)
  }
  function showDials(): void {
    const [, sign, name] = dynamicsName(dynamics.valueAsNumber)
    $('dynamicsName').textContent = sign
    dynamics.ariaValueText = name
    dynamics.style.setProperty('--at', String(dynamics.valueAsNumber))
    const bpm = tempo.valueAsNumber
    $('tempoName').textContent = `${tempoName(bpm)}, ${bpm}`
    tempo.ariaValueText = t.stage.tempo(tempoName(bpm), bpm)
    tempo.style.setProperty('--at', String((bpm - BPM_MIN) / (BPM_MAX - BPM_MIN)))
  }

  const pieces = new Map(
    PIECES.map(({ id, composer }) => {
      const label = document.createElement('label')
      label.innerHTML = `<input type="radio" name="piece" value="${id}"><span></span><small>${composer}</small>`
      const input = label.querySelector('input') as HTMLInputElement
      input.onchange = () => direct({ t: 'piece', id })
      $('pieces').append(label)
      return [id, { input, title: label.querySelector('span') as HTMLElement }] as const
    }),
  )

  function showState(s: RoomState): void {
    if (document.activeElement !== dynamics) dynamics.value = String(s.dynamics)
    if (document.activeElement !== tempo || !tempo.matches(':active')) tempo.value = String(s.bpm)
    showDials()
    engine.setDynamics(s.dynamics)
    const last = s.segments.at(-1)
    for (const [id, { input }] of pieces) input.checked = id === last?.piece
    showPlaying()
  }

  function showPlaying(): void {
    const on = playing()
    setText($('startLabel'), on ? t.stage.rejoin : t.stage.start)
    const icon = on ? '<path d="M9 6h8v28H9zM23 6h8v28h-8z"/>' : '<path d="M11 6v28l24-14z"/>'
    for (const ref of ['play', 'podiumPlay']) {
      $(ref).innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true">${icon}</svg>`
      $(ref).ariaLabel = on ? t.stage.pause : t.stage.resume
    }
  }

  addEventListener('keydown', (e) => {
    if (root.querySelector('dialog[open]')) return
    if (e.code === 'Escape') return $('panel').hidden ? leave() : toggleBackstage()
    if (e.code !== 'Space' || e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return
    e.preventDefault()
    if (started) toggle()
    else void start()
  })

  // ——— Tools ———

  $('full').onclick = () =>
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  $('full').hidden = !document.fullscreenEnabled
  const invite = $<HTMLDialogElement>('inviteDialog')
  $('invite').onclick = () => invite.showModal()
  $('inviteClose').onclick = () => invite.close()

  const dialog = $<HTMLDialogElement>('tuneDialog')
  const nameOf = (id: string) =>
    id === 'host' ? t.tuning.thisScreen : (session.musicians.find((m) => m.id === id)?.name ?? t.tuning.gone)
  $('tune').onclick = () => {
    $('tuneList').replaceChildren()
    $('tuneGo').hidden = !navigator.mediaDevices
    $('tuneText').textContent = navigator.mediaDevices ? t.tuning.how : t.tuning.noMicrophone
    dialog.showModal()
  }
  $('tuneClose').onclick = () => dialog.close()
  $('tuneGo').onclick = async () => {
    const go = $<HTMLButtonElement>('tuneGo')
    go.disabled = true
    const list = $('tuneList')
    list.replaceChildren()
    const lines = new Map<string, HTMLElement>()
    try {
      const { heard, trims } = await tune(session, engine, (id) => {
        const li = document.createElement('li')
        li.textContent = t.tuning.chirping(nameOf(id))
        lines.set(id, li)
        list.append(li)
      })
      for (const [id, delay] of heard) {
        const li = lines.get(id)
        if (!li) continue
        const name = nameOf(id)
        li.textContent = delay === null ? t.tuning.unheard(name) : t.tuning.heard(name, `${decimal(trims[id] ?? 0)}\u00a0ms`)
      }
      $('tuneText').textContent = [...heard.values()].includes(null) ? t.tuning.missed : t.tuning.done
    } catch (e) {
      const denied = e instanceof DOMException && e.name === 'NotAllowedError'
      $('tuneText').textContent = denied ? t.tuning.blocked : t.tuning.failed(e instanceof Error ? e.message : t.tuning.unknown)
    }
    go.disabled = false
  }

  function toggleBackstage(): void {
    const panel = $('panel')
    panel.hidden = !panel.hidden
    $('backstage').ariaExpanded = String(!panel.hidden)
    showBackstage()
  }
  $('backstage').onclick = toggleBackstage
  setInterval(() => !$('panel').hidden && showBackstage(), 1000)

  function showBackstage(): void {
    $('measures').innerHTML = backstage(session, engine, online)
  }

  // ——— Curtain up ———

  const panOf = (id: InstrumentId) => {
    const s = sectionOf({ cx: 0, cy: 0, r: 1, podium: 0, from: Math.PI, to: Math.PI * 2, portrait: false }, id)
    return Math.cos((s.a0 + s.a1) / 2) * 0.75
  }
  for (const inst of INSTRUMENTS) {
    chairs.set(inst.id, performer.add(inst.id, panOf(inst.id)))
    sampler.load(inst.id).catch(() => setTimeout(() => sampler.load(inst.id).catch(() => {}), 3000))
  }
  if (__SERVER__) {
    const saved = store.get<string>('code')
    const first = saved && /^[B-Z]{4}$/.test(saved) ? saved : makeCode()
    open(first, overWebSocket(first))
  } else playAlone()
  heartbeat(() => {
    if (started) performer.tick()
    guest?.view?.tick()
  })

  /** Writes the whole page in the current language. The music does not notice. */
  function speak(): void {
    for (const [ref, text] of Object.entries(t.stage.text)) setText($(ref), text)
    for (const [ref, label] of Object.entries(t.stage.labels)) $(ref).ariaLabel = label
    $('masthead').innerHTML = t.masthead
      .map(({ word, narrow }) => `<span class="${narrow ? 'narrow' : 'wide'}">${word}</span>`)
      .join(' ')
    $('colophon').innerHTML = colophon()
    for (const [id, b] of seats) setText(b, t.stage.playThe(t.instruments[id].the))
    for (const [id, { title }] of pieces) setText(title, t.pieces[id])
    showDoor()
    showDials()
    showPlaying()
    showMusicians()
  }
  languageSwitch($('language'))
  onLanguage(speak)
  speak()
  measure()

  // For the end-to-end tests and the film.
  Object.assign(window, { orchestra: { performer, engine, session: () => session } })
}
